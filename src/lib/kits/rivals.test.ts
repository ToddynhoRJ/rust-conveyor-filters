import { existsSync } from "node:fs";
import path from "node:path";
import snapshot from "@/db/item-snapshot.json";
import { describe, expect, it } from "vitest";

import { placedFilters, stationConflicts, validateKit } from "./kit";
import { RIVALS_KIT } from "./rivals";

const catalog = snapshot.items.filter((i) => !i.hidden && i.insertable);
const iconDir = path.join(process.cwd(), "public", "items", "full");

describe("Rivals kit", () => {
  it("saves: known items, icons, names, at most 30 entries", () => {
    expect(
      validateKit(RIVALS_KIT, {
        insertable: new Set(catalog.map((i) => i.shortname)),
        icons: new Set(
          catalog
            .map((i) => i.shortname)
            .filter((s) => existsSync(path.join(iconDir, `${s}.webp`))),
        ),
      }),
    ).toEqual([]);
  });

  it("never sends one item to two boxes from the same station", () => {
    expect(stationConflicts(RIVALS_KIT, catalog)).toEqual([]);
  });

  it("keeps key titles readable (Stream Deck shows about 12 characters)", () => {
    const long = placedFilters(RIVALS_KIT)
      .map((p) => p.filter.name)
      .filter((name) => name.length > 12);
    expect(long).toEqual([]);
  });
});
