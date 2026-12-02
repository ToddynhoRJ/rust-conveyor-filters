import { describe, expect, it } from "vitest";

import {
  buildStreamDeckProfile,
  STREAM_DECK_15,
  type ButtonArt,
  type DeckFolder,
} from "./profile";
import { createStoredZip, readStoredZip } from "./zip";

type Action = {
  UUID: string;
  Settings: Record<string, unknown>;
  States: { Image?: string; Title?: string }[];
};
type PageManifest = {
  Controllers: { Type: string; Actions: Record<string, Action> | null }[];
};

function filter(name: string) {
  return { name, imagePath: name, gameJson: `[{"TargetItemName":"${name}"}]` };
}

function folder(
  name: string,
  filters: ReturnType<typeof filter>[] = [],
  folders: DeckFolder[] = [],
): DeckFolder {
  return { name, imagePath: filters[0]?.imagePath ?? null, filters, folders };
}

async function build(root: DeckFolder) {
  const arts: ButtonArt[] = [];
  let n = 0;
  const entries = await buildStreamDeckProfile(root, {
    name: "Filtros",
    renderButton: async (art) => {
      arts.push(art);
      return new Uint8Array([art.kind.length]);
    },
    uuid: () => `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`,
  });
  const files = new Map(entries.map((e) => [e.name, e.data]));
  const json = <T>(name: string): T =>
    JSON.parse(new TextDecoder().decode(files.get(name)!)) as T;

  const rootManifestName = entries.find((e) =>
    /^[^/]+\.sdProfile\/manifest\.json$/.test(e.name),
  )!.name;
  const profileDir = rootManifestName.replace("manifest.json", "");
  const manifest = json<{
    Device: { Model: string };
    Name: string;
    Pages: { Current: string; Default: string; Pages: string[] };
    Version: string;
  }>(rootManifestName);

  const page = (id: string) =>
    json<PageManifest>(
      `${profileDir}Profiles/${id.toUpperCase()}/manifest.json`,
    ).Controllers[0]!.Actions ?? {};

  return { entries, files, manifest, page, profileDir, arts };
}

describe("buildStreamDeckProfile", () => {
  it("writes a v3 profile for the 15-key Stream Deck with an empty default page", async () => {
    const { manifest, page } = await build(folder("root", [filter("gears")]));

    expect(manifest.Version).toBe("3.0");
    expect(manifest.Device.Model).toBe(STREAM_DECK_15.model);
    expect(manifest.Name).toBe("Filtros");
    expect(manifest.Pages.Pages).toEqual([manifest.Pages.Current]);
    expect(manifest.Pages.Default).not.toBe(manifest.Pages.Current);
    expect(page(manifest.Pages.Default)).toEqual({});
  });

  it("makes each filter a Text action that pastes its game JSON", async () => {
    const { manifest, page, files, profileDir } = await build(
      folder("root", [filter("gears"), filter("rope")]),
    );
    const actions = page(manifest.Pages.Current);

    expect(Object.keys(actions)).toEqual(["0,0", "1,0"]);
    const gears = actions["0,0"]!;
    expect(gears.UUID).toBe("com.elgato.streamdeck.system.text");
    expect(gears.Settings).toEqual({
      isSendingEnter: false,
      isTypingMode: false,
      pastedText: '[{"TargetItemName":"gears"}]',
    });
    expect(gears.States[0]!.Title).toBe("gears");
    const image = `${profileDir}Profiles/${manifest.Pages.Current.toUpperCase()}/${gears.States[0]!.Image}`;
    expect(files.has(image)).toBe(true);
  });

  it("puts folders first, each opening its own page with a back key at 0,0", async () => {
    const { manifest, page } = await build(
      folder(
        "root",
        [filter("rope")],
        [folder("Fornalha", [filter("metal.ore"), filter("sulfur.ore")])],
      ),
    );
    const root = page(manifest.Pages.Current);

    const folderKey = root["0,0"]!;
    expect(folderKey.UUID).toBe("com.elgato.streamdeck.profile.openchild");
    expect(folderKey.States[0]!.Title).toBe("Fornalha");
    expect(root["1,0"]!.Settings.pastedText).toContain("rope");

    const child = page(folderKey.Settings.ProfileUUID as string);
    expect(child["0,0"]!.UUID).toBe(
      "com.elgato.streamdeck.profile.backtoparent",
    );
    expect(child["1,0"]!.Settings.pastedText).toContain("metal.ore");
    expect(child["2,0"]!.Settings.pastedText).toContain("sulfur.ore");
    // Folder pages are reached through the folder key, not listed as pages.
    expect(manifest.Pages.Pages).toHaveLength(1);
  });

  it("fills keys row by row: 5 columns, 3 rows", async () => {
    const many = Array.from({ length: 15 }, (_, i) => filter(`item${i}`));
    const { manifest, page } = await build(folder("root", many));
    const keys = Object.keys(page(manifest.Pages.Current));

    expect(keys).toHaveLength(15);
    expect(keys.slice(0, 6)).toEqual([
      "0,0",
      "1,0",
      "2,0",
      "3,0",
      "4,0",
      "0,1",
    ]);
    expect(keys[14]).toBe("4,2");
  });

  it("moves what does not fit into a 'more' folder on the last key", async () => {
    const many = Array.from({ length: 20 }, (_, i) => filter(`item${i}`));
    const { manifest, page, arts } = await build(folder("root", many));
    const root = page(manifest.Pages.Current);

    expect(Object.keys(root)).toHaveLength(15);
    const more = root["4,2"]!;
    expect(more.UUID).toBe("com.elgato.streamdeck.profile.openchild");
    expect(arts.some((a) => a.kind === "more")).toBe(true);

    const rest = page(more.Settings.ProfileUUID as string);
    // back key + the 6 filters that did not fit (14 shown on the root page)
    expect(Object.keys(rest)).toHaveLength(7);
    expect(rest["1,0"]!.Settings.pastedText).toContain("item14");
    expect(rest["1,1"]!.Settings.pastedText).toContain("item19");
  });

  it("shortens long titles so they fit on a key", async () => {
    const { manifest, page } = await build(
      folder("root", [filter("Auto Ore Smelter (Large Furnace)")]),
    );
    const title = page(manifest.Pages.Current)["0,0"]!.States[0]!.Title!;
    expect(title.length).toBeLessThanOrEqual(13);
    expect(title.endsWith("…")).toBe(true);
  });

  it("produces entries that survive a zip round trip", async () => {
    const { entries } = await build(folder("root", [filter("gears")]));
    const back = readStoredZip(createStoredZip(entries));

    expect(back.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    expect(back.map((e) => Array.from(e.data))).toEqual(
      entries.map((e) => Array.from(e.data)),
    );
  });
});
