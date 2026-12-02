import { MAX_FILTER_ITEMS } from "@/config/constants";
import {
  isOutputContainer,
  type OutputContainerShortname,
} from "@/lib/output-containers/container-table";

/**
 * A kit is a ready-made set of filters, organised in folders, that a script
 * writes into one account (see src/scripts/kits/apply.ts). Folders become
 * Stream Deck folders when the account downloads its profile.
 */

/** The game's item categories (TargetCategory in the exported JSON). */
export const GAME_CATEGORIES = {
  Weapons: 0,
  Construction: 1,
  Items: 2,
  Resources: 3,
  Clothing: 4,
  Tools: 5,
  Medical: 6,
  Food: 7,
  Ammo: 8,
  Traps: 9,
  Other: 10,
  Components: 13,
  Electrical: 16,
  Fun: 17,
} as const;

export type GameCategory = keyof typeof GAME_CATEGORIES;

/** Same meaning as the filter fields on the site; 0 or missing = no limit. */
export interface KitAmounts {
  max?: number;
  buffer?: number;
  min?: number;
}

export type KitEntry =
  | (KitAmounts & { item: string })
  | (KitAmounts & { category: GameCategory });

export interface KitFilter {
  /** Stable id: re-applying the kit finds the filter by it. */
  slug: string;
  name: string;
  /** Item shortname whose icon the filter (and its Stream Deck key) shows. */
  image: string;
  description: string;
  container?: OutputContainerShortname;
  /**
   * Filters of one station pull from the same box, so no item may match two
   * of them (a test checks it). Leave it out for filters meant to share items,
   * like several furnaces fed from one ore box.
   */
  station?: string;
  entries: KitEntry[];
}

export interface KitSubfolder {
  name: string;
  filters: KitFilter[];
}

export interface KitFolder {
  /** null = no folder (first page of the Stream Deck). */
  name: string | null;
  filters: KitFilter[];
  subfolders?: KitSubfolder[];
}

export interface Kit {
  id: string;
  folders: KitFolder[];
}

export interface PlacedKitFilter {
  folder: string | null;
  subfolder: string | null;
  filter: KitFilter;
}

const NAME_MAX = 50;
const DESCRIPTION_MAX = 255;

/** Appended to the description so a re-run recognises the filter. */
export function kitMarker(kit: Kit, filter: KitFilter) {
  return `[kit:${kit.id}/${filter.slug}]`;
}

export function kitDescription(kit: Kit, filter: KitFilter) {
  return `${filter.description} ${kitMarker(kit, filter)}`;
}

export function placedFilters(kit: Kit): PlacedKitFilter[] {
  return kit.folders.flatMap((folder) => [
    ...folder.filters.map((filter) => ({
      folder: folder.name,
      subfolder: null,
      filter,
    })),
    ...(folder.subfolders ?? []).flatMap((sub) =>
      sub.filters.map((filter) => ({
        folder: folder.name,
        subfolder: sub.name,
        filter,
      })),
    ),
  ]);
}

export function entryKey(entry: KitEntry) {
  return "item" in entry ? `item:${entry.item}` : `category:${entry.category}`;
}

/** Item category names as the item data spells them, to the game's. */
export const ITEM_CATEGORY_TO_GAME: Record<string, GameCategory> = {
  Weapon: "Weapons",
  Construction: "Construction",
  Items: "Items",
  Resources: "Resources",
  Attire: "Clothing",
  Tool: "Tools",
  Medical: "Medical",
  Food: "Food",
  Ammunition: "Ammo",
  Traps: "Traps",
  Misc: "Other",
  Component: "Components",
  Electrical: "Electrical",
  Fun: "Fun",
};

export interface CatalogItem {
  shortname: string;
  /** As the item data spells it ("Weapon", "Attire", ...). */
  category: string;
}

/** The item shortnames an entry matches. */
export function entryItems(entry: KitEntry, catalog: readonly CatalogItem[]) {
  if ("item" in entry) return [entry.item];
  return catalog
    .filter((i) => ITEM_CATEGORY_TO_GAME[i.category] === entry.category)
    .map((i) => i.shortname);
}

/**
 * Items two filters of the same station both match: the two conveyors would
 * race for them, so they'd end up split between two boxes.
 */
export function stationConflicts(kit: Kit, catalog: readonly CatalogItem[]) {
  const claims = new Map<string, Map<string, string>>(); // station -> item -> slug
  const conflicts: string[] = [];
  for (const { filter } of placedFilters(kit)) {
    if (!filter.station) continue;
    const claimed = claims.get(filter.station) ?? new Map<string, string>();
    claims.set(filter.station, claimed);
    for (const entry of filter.entries) {
      for (const item of entryItems(entry, catalog)) {
        const owner = claimed.get(item);
        if (owner && owner !== filter.slug) {
          conflicts.push(
            `${filter.station}: ${item} in ${owner} and ${filter.slug}`,
          );
        }
        claimed.set(item, filter.slug);
      }
    }
  }
  return conflicts;
}

/** Items no filter of the station takes: they stay in the station's box. */
export function stationLeftovers(
  kit: Kit,
  station: string,
  catalog: readonly CatalogItem[],
) {
  const taken = new Set(
    placedFilters(kit)
      .filter((p) => p.filter.station === station)
      .flatMap((p) => p.filter.entries.flatMap((e) => entryItems(e, catalog))),
  );
  return catalog.map((i) => i.shortname).filter((s) => !taken.has(s));
}

export interface KnownItems {
  /** Shortnames that can go in a filter. */
  insertable: ReadonlySet<string>;
  /** Shortnames with an icon. */
  icons: ReadonlySet<string>;
}

/** Everything that would make the kit fail to save or behave oddly. */
export function validateKit(kit: Kit, known: KnownItems): string[] {
  const problems: string[] = [];
  const slugs = new Set<string>();

  for (const folder of kit.folders) {
    if (folder.name !== null && !folder.name.trim()) {
      problems.push("folder with an empty name");
    }
    if (!folder.name && folder.subfolders?.length) {
      problems.push("subfolders need a named folder");
    }
  }

  for (const { filter } of placedFilters(kit)) {
    const at = `${filter.slug}`;
    if (slugs.has(filter.slug)) problems.push(`${at}: slug used twice`);
    slugs.add(filter.slug);
    if (!/^[a-z0-9-]+$/.test(filter.slug)) problems.push(`${at}: bad slug`);
    if (filter.name.length < 2 || filter.name.length > NAME_MAX) {
      problems.push(`${at}: name must have 2 to ${NAME_MAX} characters`);
    }
    if (kitDescription(kit, filter).length > DESCRIPTION_MAX) {
      problems.push(`${at}: description too long`);
    }
    if (!known.icons.has(filter.image)) {
      problems.push(`${at}: no icon for ${filter.image}`);
    }
    if (filter.container && !isOutputContainer(filter.container)) {
      problems.push(`${at}: unknown output container ${filter.container}`);
    }
    if (filter.entries.length === 0) problems.push(`${at}: no entries`);
    if (filter.entries.length > MAX_FILTER_ITEMS) {
      problems.push(
        `${at}: ${filter.entries.length} entries, the game takes ${MAX_FILTER_ITEMS}`,
      );
    }

    const seen = new Set<string>();
    for (const entry of filter.entries) {
      const key = entryKey(entry);
      if (seen.has(key)) problems.push(`${at}: ${key} twice`);
      seen.add(key);
      if ("item" in entry && !known.insertable.has(entry.item)) {
        problems.push(`${at}: unknown item ${entry.item}`);
      }
      if ("category" in entry && !(entry.category in GAME_CATEGORIES)) {
        problems.push(`${at}: unknown category ${entry.category}`);
      }
      for (const field of ["max", "buffer", "min"] as const) {
        const value = entry[field];
        if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
          problems.push(`${at}: ${key} ${field} must be a whole number >= 0`);
        }
      }
    }
  }
  return problems;
}
