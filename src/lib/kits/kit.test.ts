import { describe, expect, it } from "vitest";

import {
  kitDescription,
  placedFilters,
  stationConflicts,
  stationLeftovers,
  validateKit,
  type Kit,
  type KitFilter,
} from "./kit";

const known = {
  insertable: new Set(["wood", "metal.ore", "rifle.ak"]),
  icons: new Set(["wood", "rifle.ak"]),
};

function filter(over: Partial<KitFilter> = {}): KitFilter {
  return {
    slug: "lenha",
    name: "Lenha",
    image: "wood",
    description: "Só madeira.",
    entries: [{ item: "wood" }],
    ...over,
  };
}

describe("validateKit", () => {
  it("accepts a small valid kit", () => {
    const kit: Kit = {
      id: "t",
      folders: [
        {
          name: "Fornalhas",
          filters: [filter()],
          subfolders: [
            {
              name: "Grande",
              filters: [
                filter({
                  slug: "grande",
                  container: "furnace.large",
                  entries: [
                    { item: "wood", max: 5 },
                    { category: "Resources" },
                  ],
                }),
              ],
            },
          ],
        },
        { name: null, filters: [filter({ slug: "solto" })] },
      ],
    };
    expect(validateKit(kit, known)).toEqual([]);
  });

  it("reports what would fail to save", () => {
    const kit: Kit = {
      id: "t",
      folders: [
        {
          name: "A",
          filters: [
            filter({ slug: "x" }),
            filter({ slug: "x" }),
            filter({
              slug: "y",
              image: "metal.ore",
              entries: [{ item: "wood" }, { item: "wood" }, { item: "c4" }],
            }),
            filter({ slug: "z", entries: [] }),
            filter({ slug: "w", entries: [{ item: "wood", max: -1 }] }),
            filter({
              slug: "v",
              entries: Array.from({ length: 31 }, () => ({ item: "wood" })),
            }),
          ],
        },
      ],
    };
    const problems = validateKit(kit, known).join("\n");
    expect(problems).toContain("x: slug used twice");
    expect(problems).toContain("y: no icon for metal.ore");
    expect(problems).toContain("y: item:wood twice");
    expect(problems).toContain("y: unknown item c4");
    expect(problems).toContain("z: no entries");
    expect(problems).toContain("w: item:wood max must be a whole number >= 0");
    expect(problems).toContain("v: 31 entries, the game takes 30");
  });

  it("keeps the marker inside the description limit", () => {
    const kit: Kit = {
      id: "t",
      folders: [
        { name: "A", filters: [filter({ description: "x".repeat(250) })] },
      ],
    };
    expect(validateKit(kit, known)).toContain("lenha: description too long");
  });
});

describe("stationConflicts", () => {
  const catalog = [
    { shortname: "wood", category: "Resources" },
    { shortname: "metal.ore", category: "Resources" },
    { shortname: "rifle.ak", category: "Weapon" },
  ];

  it("finds an item two filters of one station would race for", () => {
    const kit: Kit = {
      id: "t",
      folders: [
        {
          name: "A",
          filters: [
            filter({
              slug: "a",
              station: "doca",
              entries: [{ category: "Resources" }],
            }),
            filter({
              slug: "b",
              station: "doca",
              entries: [{ item: "metal.ore" }],
            }),
            filter({
              slug: "c",
              station: "doca",
              entries: [{ category: "Weapons" }],
            }),
            // other stations and station-less filters may share items
            filter({
              slug: "d",
              station: "forno",
              entries: [{ item: "wood" }],
            }),
            filter({ slug: "e", entries: [{ item: "wood" }] }),
          ],
        },
      ],
    };
    expect(stationConflicts(kit, catalog)).toEqual([
      "doca: metal.ore in a and b",
    ]);
    expect(stationLeftovers(kit, "forno", catalog)).toEqual([
      "metal.ore",
      "rifle.ak",
    ]);
  });
});

describe("placedFilters", () => {
  it("lists folder filters, then subfolder filters, keeping the order", () => {
    const kit: Kit = {
      id: "t",
      folders: [
        {
          name: "A",
          filters: [filter({ slug: "a1" })],
          subfolders: [{ name: "S", filters: [filter({ slug: "s1" })] }],
        },
        { name: null, filters: [filter({ slug: "r1" })] },
      ],
    };
    expect(
      placedFilters(kit).map((p) => [p.folder, p.subfolder, p.filter.slug]),
    ).toEqual([
      ["A", null, "a1"],
      ["A", "S", "s1"],
      [null, null, "r1"],
    ]);
    expect(kitDescription(kit, filter({ slug: "a1" }))).toBe(
      "Só madeira. [kit:t/a1]",
    );
  });
});
