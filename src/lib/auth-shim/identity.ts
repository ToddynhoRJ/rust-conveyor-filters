/**
 * Identity for the self-hosted fork.
 *
 * The fork runs behind Cloudflare Access instead of Clerk. Access signs every
 * request it lets through with a JWT (`Cf-Access-Jwt-Assertion`) that carries
 * the visitor's e-mail. Users are derived from that e-mail, so there is no user
 * table: `toddy@example.com` is always the user `cf_toddy`, and the id can be
 * turned back into the username (creator pages look users up by username).
 *
 * Local dev has no Access in front, so `AUTH_DEV_EMAIL` stands in for the
 * visitor, and only while `CF_ACCESS_AUD` is unset.
 */

export interface ShimEmailAddress {
  id: string;
  emailAddress: string;
}

export interface ShimExternalAccount {
  provider: string;
  username: string | null;
  providerUserId: string;
}

export interface User {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  imageUrl: string;
  hasImage: boolean;
  primaryEmailAddressId: string | null;
  primaryEmailAddress: ShimEmailAddress | null;
  emailAddresses: ShimEmailAddress[];
  externalAccounts: ShimExternalAccount[];
  publicMetadata: UserPublicMetadata & Record<string, unknown>;
  privateMetadata: Record<string, unknown>;
  unsafeMetadata: Record<string, unknown>;
  createdAt: number;
}

const ID_PREFIX = "cf_";
const AVATAR = "/logo.png";

export function usernameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const cleaned = local
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32);
  return cleaned || "user";
}

export function userIdFromUsername(username: string): string {
  return `${ID_PREFIX}${username}`;
}

export function userFromUsername(username: string, email?: string): User {
  const primary = email
    ? { id: `email_${username}`, emailAddress: email }
    : null;
  return {
    id: userIdFromUsername(username),
    username,
    firstName: username,
    lastName: null,
    fullName: username,
    imageUrl: AVATAR,
    hasImage: false,
    primaryEmailAddressId: primary?.id ?? null,
    primaryEmailAddress: primary,
    emailAddresses: primary ? [primary] : [],
    externalAccounts: [],
    // A private instance: no ads, no donation prompts, for everyone.
    publicMetadata: { isAdFree: true },
    privateMetadata: {},
    unsafeMetadata: {},
    createdAt: 0,
  };
}

export function userFromEmail(email: string): User {
  return userFromUsername(usernameFromEmail(email), email);
}

/** Only ids this shim minted resolve; anything else (old Clerk ids) is unknown. */
export function userFromId(id: string): User | null {
  if (!id.startsWith(ID_PREFIX) || id.length === ID_PREFIX.length) return null;
  return userFromUsername(id.slice(ID_PREFIX.length));
}

// ---------------------------------------------------------------------------
// Cloudflare Access JWT (RS256), verified with WebCrypto so it runs anywhere.

interface AccessClaims {
  aud?: string | string[];
  email?: string;
  exp?: number;
  nbf?: number;
  iss?: string;
}

interface Jwk extends JsonWebKey {
  kid?: string;
}

const CERTS_TTL_MS = 60 * 60 * 1000;
let certsCache: { url: string; at: number; keys: Jwk[] } | null = null;

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson<T>(segment: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment))) as T;
}

async function loadCerts(teamDomain: string, force = false): Promise<Jwk[]> {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  const fresh =
    certsCache &&
    certsCache.url === url &&
    Date.now() - certsCache.at < CERTS_TTL_MS;
  if (fresh && !force) return certsCache!.keys;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Access certs: HTTP ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  certsCache = { url, at: Date.now(), keys: body.keys ?? [] };
  return certsCache.keys;
}

export async function verifyAccessJwt(
  token: string,
  teamDomain: string,
  audience: string,
  now: number = Date.now(),
): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [
    string,
    string,
    string,
  ];

  let header: { alg?: string; kid?: string };
  let claims: AccessClaims;
  try {
    header = decodeJson(headerPart);
    claims = decodeJson(payloadPart);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;

  let jwk = (await loadCerts(teamDomain)).find((k) => k.kid === header.kid);
  // Access rotates keys; a kid we have never seen means our cache is stale.
  if (!jwk) {
    jwk = (await loadCerts(teamDomain, true)).find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlToBytes(signaturePart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) return null;

  const seconds = Math.floor(now / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(audience)) return null;
  if (claims.iss !== `https://${teamDomain}`) return null;
  if (typeof claims.exp !== "number" || claims.exp <= seconds) return null;
  if (typeof claims.nbf === "number" && claims.nbf > seconds + 60) return null;
  if (!claims.email) return null;
  return claims.email.toLowerCase();
}

/** Who is making this request, or null. Never throws. */
export async function emailFromHeaders(
  headers: Headers,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const audience = env.CF_ACCESS_AUD;
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN;

  if (!audience) {
    // Dev only: no Access in front, so trust the configured stand-in.
    return env.AUTH_DEV_EMAIL?.toLowerCase() || null;
  }
  if (!teamDomain) return null;

  const token = headers.get("cf-access-jwt-assertion");
  if (!token) return null;
  try {
    return await verifyAccessJwt(token, teamDomain, audience);
  } catch (error) {
    console.error("[auth-shim] Access JWT check failed", error);
    return null;
  }
}
