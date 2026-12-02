import { describe, expect, it } from "vitest";

import type { FilterItemDTO } from "@/types/filter";

import { toDeckTree, toGameJson, type OwnedFilter } from "./from-filters";

function item(shortname: string): FilterItemDTO {
  return {
    item: {
      name: shortname,
      imagePath: shortname,
      iconVersion: null,
      shortname,
    },
    category: null,
    max: 0,
    buffer: 0,
    min: 0,
  };
}

function owned(
  name: string,
  categoryId: number | null,
  order = 0,
): OwnedFilter {
  return {
    name,
    imagePath: name,
    categoryId,
    order,
    filterItems: [item(name)],
  };
}

describe("toGameJson", () => {
  it("is the site's export on a single line", () => {
    const json = toGameJson([item("gears"), item("rope")]);
    expect(json).not.toContain("\n");
    expect(JSON.parse(json)).toEqual([
      {
        TargetCategory: null,
        MaxAmountInOutput: 0,
        BufferAmount: 0,
        MinAmountInInput: 0,
        IsBlueprint: false,
        TargetItemName: "gears",
      },
      {
        TargetCategory: null,
        MaxAmountInOutput: 0,
        BufferAmount: 0,
        MinAmountInInput: 0,
        IsBlueprint: false,
        TargetItemName: "rope",
      },
    ]);
  });
});

describe("toDeckTree", () => {
  it("turns categories into folders and keeps loose filters on the root", () => {
    const furnace = owned("metal.ore", 1);
    const loose = [owned("rope", null, 1), owned("gears", null, 0)];

    const tree = toDeckTree(
      [{ name: "Fornalha", filters: [furnace], subCategories: [] }],
      [furnace, ...loose],
    );

    expect(tree.folders.map((f) => f.name)).toEqual(["Fornalha"]);
    expect(tree.folders[0]!.imagePath).toBe("metal.ore");
    expect(tree.filters.map((f) => f.name)).toEqual(["gears", "rope"]);
  });

  it("nests subcategories and drops empty folders", () => {
    const tree = toDeckTree(
      [
        {
          name: "Armas",
          filters: [],
          subCategories: [
            { name: "T3", filters: [owned("rifle.ak", 2)] },
            { name: "Vazia", filters: [] },
          ],
        },
        { name: "Nada", filters: [], subCategories: [] },
      ],
      [],
    );

    expect(tree.folders.map((f) => f.name)).toEqual(["Armas"]);
    const armas = tree.folders[0]!;
    expect(armas.folders.map((f) => f.name)).toEqual(["T3"]);
    // A folder with only subfolders borrows the first icon below it.
    expect(armas.imagePath).toBe("rifle.ak");
  });
});
