import { randomUUID } from "node:crypto";

import type { ZipEntry } from "./zip";

/**
 * Builds a Stream Deck profile (the files inside a `.streamDeckProfile` zip)
 * from a tree of filters.
 *
 * Each filter becomes a native Stream Deck "Text" action in paste mode: one
 * press puts the filter's game JSON on the clipboard and sends Ctrl+V, which
 * is how Rust's conveyor screen imports a filter. No plugin needed.
 *
 * Folders become Stream Deck folders (a key that opens a page with a back key
 * at the top left). A page that runs out of keys moves the rest behind a
 * "more" key on its last slot.
 *
 * The layout mirrors what Stream Deck 6.x writes to ProfilesV3: a root
 * manifest listing the top-level page, and every page (folders included)
 * under `Profiles/<UPPERCASE-UUID>/` with its key images beside it.
 */

export interface DeckFilter {
  name: string;
  /** Item shortname whose icon goes on the key. */
  imagePath: string;
  /** What gets pasted in game: the filter as Rust exports it, one line. */
  gameJson: string;
}

export interface DeckFolder {
  name: string;
  imagePath: string | null;
  filters: DeckFilter[];
  folders: DeckFolder[];
}

export interface DeckLayout {
  /** Elgato model code written in the manifest. */
  model: string;
  columns: number;
  rows: number;
}

/** Stream Deck / Stream Deck MK.2: 15 keys, 5 × 3. */
export const STREAM_DECK_15: DeckLayout = {
  model: "20GAA9902",
  columns: 5,
  rows: 3,
};

export type ButtonArt =
  | { kind: "filter"; imagePath: string }
  | { kind: "folder"; imagePath: string | null }
  | { kind: "more" };

export interface ProfileOptions {
  name: string;
  layout?: DeckLayout;
  /** PNG bytes for a key (144 × 144 looks sharp on every model). */
  renderButton: (art: ButtonArt) => Promise<Uint8Array>;
  /** Injected for deterministic tests. */
  uuid?: () => string;
}

const MAX_TITLE = 12;

export function keyTitle(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length <= MAX_TITLE) return clean;
  return `${clean.slice(0, MAX_TITLE - 1).trimEnd()}…`;
}

type Entry =
  | { type: "filter"; filter: DeckFilter }
  | { type: "folder"; folder: DeckFolder };

const entriesOf = (folder: DeckFolder): Entry[] => [
  ...folder.folders.map((f) => ({ type: "folder" as const, folder: f })),
  ...folder.filters.map((f) => ({ type: "filter" as const, filter: f })),
];

const IMAGE_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export async function buildStreamDeckProfile(
  root: DeckFolder,
  options: ProfileOptions,
): Promise<ZipEntry[]> {
  const layout = options.layout ?? STREAM_DECK_15;
  const uuid = options.uuid ?? (() => randomUUID());
  const keyCount = layout.columns * layout.rows;
  const keyAt = (index: number) =>
    `${index % layout.columns},${Math.floor(index / layout.columns)}`;

  const profileDir = `${uuid().toUpperCase()}.sdProfile/`;
  const pages: ZipEntry[] = [];
  let imageCount = 0;

  const json = (value: unknown) =>
    new TextEncoder().encode(JSON.stringify(value));

  /** Renders a page and its sub-pages; returns the page id (lowercase). */
  async function buildPage(entries: Entry[], hasBack: boolean) {
    const pageId = uuid().toLowerCase();
    const pageDir = `${profileDir}Profiles/${pageId.toUpperCase()}/`;
    const images: ZipEntry[] = [];
    const actions: Record<string, unknown> = {};

    const addImage = async (art: ButtonArt) => {
      const id = `${String(imageCount++).padStart(4, "0")}${Array.from(
        { length: 22 },
        (_, i) => IMAGE_ALPHABET[(imageCount * 7 + i * 13) % 36],
      ).join("")}Z`;
      const file = `Images/${id}.png`;
      images.push({
        name: pageDir + file,
        data: await options.renderButton(art),
      });
      return file;
    };

    const folderKey = async (
      title: string,
      art: ButtonArt,
      childId: string,
    ) => ({
      ActionID: uuid().toLowerCase(),
      LinkedTitle: false,
      Name: "Create Folder",
      Plugin: {
        Name: "Create Folder",
        UUID: "com.elgato.streamdeck.profile.openchild",
        Version: "1.0",
      },
      Resources: null,
      Settings: { ProfileUUID: childId },
      State: 0,
      States: [
        {
          FontSize: 10,
          Image: await addImage(art),
          ShowTitle: true,
          Title: keyTitle(title),
          TitleAlignment: "bottom",
          TitleColor: "#ffffff",
        },
      ],
      UUID: "com.elgato.streamdeck.profile.openchild",
    });

    const capacity = keyCount - (hasBack ? 1 : 0);
    const overflows = entries.length > capacity;
    const shown = overflows ? entries.slice(0, capacity - 1) : entries;
    const rest = overflows ? entries.slice(capacity - 1) : [];

    let slot = hasBack ? 1 : 0;
    if (hasBack) {
      actions[keyAt(0)] = {
        ActionID: uuid().toLowerCase(),
        LinkedTitle: true,
        Name: "Parent Folder",
        Plugin: {
          Name: "Parent Folder",
          UUID: "com.elgato.streamdeck.profile.backtoparent",
          Version: "1.0",
        },
        Resources: null,
        Settings: {},
        State: 0,
        States: [{}],
        UUID: "com.elgato.streamdeck.profile.backtoparent",
      };
    }

    for (const entry of shown) {
      const key = keyAt(slot++);
      if (entry.type === "folder") {
        const childId = await buildPage(entriesOf(entry.folder), true);
        actions[key] = await folderKey(
          entry.folder.name,
          { kind: "folder", imagePath: entry.folder.imagePath },
          childId,
        );
        continue;
      }
      const { filter } = entry;
      actions[key] = {
        ActionID: uuid().toLowerCase(),
        LinkedTitle: false,
        Name: "Text",
        Plugin: {
          Name: "Text",
          UUID: "com.elgato.streamdeck.system.text",
          Version: "1.0",
        },
        Resources: null,
        Settings: {
          isSendingEnter: false,
          isTypingMode: false,
          pastedText: filter.gameJson,
        },
        State: 0,
        States: [
          {
            FontSize: 10,
            Image: await addImage({
              kind: "filter",
              imagePath: filter.imagePath,
            }),
            ShowTitle: true,
            Title: keyTitle(filter.name),
            TitleAlignment: "bottom",
            TitleColor: "#ffffff",
          },
        ],
        UUID: "com.elgato.streamdeck.system.text",
      };
    }

    if (rest.length) {
      const childId = await buildPage(rest, true);
      actions[keyAt(slot)] = await folderKey(
        "Mais…",
        { kind: "more" },
        childId,
      );
    }

    pages.push(
      { name: pageDir, data: new Uint8Array() },
      { name: `${pageDir}Images/`, data: new Uint8Array() },
      ...images,
      {
        name: `${pageDir}manifest.json`,
        data: json({
          Controllers: [{ Actions: actions, Type: "Keypad" }],
          Icon: "",
          Name: "",
        }),
      },
    );
    return pageId;
  }

  const currentId = await buildPage(entriesOf(root), false);

  // Stream Deck keeps an empty "default" page next to the real ones.
  const defaultId = uuid().toLowerCase();
  const defaultDir = `${profileDir}Profiles/${defaultId.toUpperCase()}/`;

  return [
    { name: profileDir, data: new Uint8Array() },
    {
      name: `${profileDir}manifest.json`,
      data: json({
        Device: { Model: layout.model, UUID: "" },
        Name: options.name,
        Pages: { Current: currentId, Default: defaultId, Pages: [currentId] },
        Version: "3.0",
      }),
    },
    { name: `${profileDir}Profiles/`, data: new Uint8Array() },
    { name: defaultDir, data: new Uint8Array() },
    { name: `${defaultDir}Images/`, data: new Uint8Array() },
    {
      name: `${defaultDir}manifest.json`,
      data: json({
        Controllers: [{ Actions: null, Type: "Keypad" }],
        Icon: "",
        Name: "",
      }),
    },
    ...pages,
  ];
}
