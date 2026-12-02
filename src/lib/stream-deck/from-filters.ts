import { exportConveyorFilter } from "@/utils/export-conveyor-filter";

import type { FilterItemDTO } from "@/types/filter";

import type { DeckFilter, DeckFolder } from "./profile";

/** The bits of an owner's filter the Stream Deck needs. */
export interface OwnedFilter {
  name: string;
  imagePath: string;
  categoryId: number | null;
  order: number;
  filterItems: FilterItemDTO[];
}

export interface OwnedCategory {
  name: string;
  filters: OwnedFilter[];
  subCategories: { name: string; filters: OwnedFilter[] }[];
}

/** One line, exactly what the site's Export button copies (minus the indent). */
export function toGameJson(items: FilterItemDTO[]): string {
  return JSON.stringify(JSON.parse(exportConveyorFilter(items)));
}

function toDeckFilter(filter: OwnedFilter): DeckFilter {
  return {
    name: filter.name,
    imagePath: filter.imagePath,
    gameJson: toGameJson(filter.filterItems),
  };
}

const byOrder = (a: OwnedFilter, b: OwnedFilter) => a.order - b.order;

function hasFilters(folder: DeckFolder): boolean {
  return folder.filters.length > 0 || folder.folders.some(hasFilters);
}

function coverOf(folder: DeckFolder): string | null {
  return (
    folder.filters[0]?.imagePath ??
    folder.folders.map(coverOf).find((cover) => cover !== null) ??
    null
  );
}

function folderOf(name: string, filters: DeckFilter[], folders: DeckFolder[]) {
  const folder: DeckFolder = { name, imagePath: null, filters, folders };
  folder.imagePath = coverOf(folder);
  return folder;
}

/**
 * My Filters → Stream Deck: each category is a folder, each subcategory a
 * folder inside it, and filters without a category sit on the first page.
 * Empty folders are left out. Order follows the site's own ordering.
 */
export function toDeckTree(
  categories: OwnedCategory[],
  allFilters: OwnedFilter[],
): DeckFolder {
  const folders = categories
    .map((category) =>
      folderOf(
        category.name,
        [...category.filters].sort(byOrder).map(toDeckFilter),
        category.subCategories
          .map((sub) =>
            folderOf(
              sub.name,
              [...sub.filters].sort(byOrder).map(toDeckFilter),
              [],
            ),
          )
          .filter(hasFilters),
      ),
    )
    .filter(hasFilters);

  const loose = allFilters
    .filter((f) => f.categoryId === null)
    .sort(byOrder)
    .map(toDeckFilter);

  return folderOf("Filtros", loose, folders);
}
