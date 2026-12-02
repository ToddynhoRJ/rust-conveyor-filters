import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  emailFromHeaders,
  userFromEmail,
  userFromId,
  usernameFromEmail,
  verifyAccessJwt,
} from "./identity";

const TEAM = "team-test.cloudflareaccess.com";
const AUD = "aud-123";
const NOW = Date.UTC(2026, 11, 1, 12);

let privateKey: CryptoKey;
let publicJwk: JsonWebKey & { kid: string };

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const b64json = (value: unknown) =>
  b64url(new TextEncoder().encode(JSON.stringify(value)));

async function sign(
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { alg: "RS256", kid: "k1" },
  key: CryptoKey = privateKey,
) {
  const body = `${b64json(header)}.${b64json(claims)}`;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(body),
  );
  return `${body}.${b64url(new Uint8Array(signature))}`;
}

const goodClaims = () => ({
  aud: [AUD],
  email: "Toddy@Example.com",
  iss: `https://${TEAM}`,
  exp: NOW / 1000 + 600,
});

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  privateKey = pair.privateKey;
  publicJwk = {
    ...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    kid: "k1",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ keys: [publicJwk] })),
  );
});

afterEach(() => {
  vi.mocked(fetch).mockClear();
});

describe("users derived from e-mail", () => {
  it("turns the e-mail's local part into a stable username and id", () => {
    expect(usernameFromEmail("Toddy.Plays+rust@x.com")).toBe(
      "toddy_plays_rust",
    );
    const user = userFromEmail("toddy@x.com");
    expect(user.id).toBe("cf_toddy");
    expect(user.primaryEmailAddress?.emailAddress).toBe("toddy@x.com");
    expect(userFromId(user.id)?.username).toBe("toddy");
  });

  it("does not resolve ids it did not mint", () => {
    expect(userFromId("user_2abc")).toBeNull();
    expect(userFromId("cf_")).toBeNull();
  });
});

describe("verifyAccessJwt", () => {
  it("accepts a valid Access token and returns the e-mail, lowercased", async () => {
    const token = await sign(goodClaims());
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBe(
      "toddy@example.com",
    );
  });

  it("rejects a token for another application", async () => {
    const token = await sign({ ...goodClaims(), aud: ["other-app"] });
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const token = await sign({ ...goodClaims(), exp: NOW / 1000 - 1 });
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBeNull();
  });

  it("rejects a token from another Access team", async () => {
    const token = await sign({
      ...goodClaims(),
      iss: "https://evil.cloudflareaccess.com",
    });
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBeNull();
  });

  it("rejects a token whose payload was edited after signing", async () => {
    const token = await sign(goodClaims());
    const [h, , s] = token.split(".");
    const forged = `${h}.${b64json({ ...goodClaims(), email: "boss@x.com" })}.${s}`;
    expect(await verifyAccessJwt(forged, TEAM, AUD, NOW)).toBeNull();
  });

  it("rejects a token signed by a key Access never published", async () => {
    const other = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );
    const token = await sign(
      goodClaims(),
      { alg: "RS256", kid: "k1" },
      other.privateKey,
    );
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBeNull();
  });

  it("rejects unsigned tokens", async () => {
    const token = `${b64json({ alg: "none", kid: "k1" })}.${b64json(goodClaims())}.`;
    expect(await verifyAccessJwt(token, TEAM, AUD, NOW)).toBeNull();
  });
});

describe("emailFromHeaders", () => {
  it("uses the dev stand-in only while Access is not configured", async () => {
    const headers = new Headers();
    expect(
      await emailFromHeaders(headers, { AUTH_DEV_EMAIL: "Dev@Local" } as never),
    ).toBe("dev@local");
    expect(
      await emailFromHeaders(headers, {
        AUTH_DEV_EMAIL: "dev@local",
        CF_ACCESS_AUD: AUD,
        CF_ACCESS_TEAM_DOMAIN: TEAM,
      } as never),
    ).toBeNull();
  });

  it("reads the Access header once Access is configured", async () => {
    const headers = new Headers({
      "cf-access-jwt-assertion": await sign({
        ...goodClaims(),
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    });
    expect(
      await emailFromHeaders(headers, {
        CF_ACCESS_AUD: AUD,
        CF_ACCESS_TEAM_DOMAIN: TEAM,
      } as never),
    ).toBe("toddy@example.com");
  });
});
