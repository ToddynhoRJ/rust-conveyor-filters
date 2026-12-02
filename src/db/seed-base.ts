/**
 * Fork-only seed: the game data the app needs (item categories, items, tags),
 * without the demo accounts and filters `seed.ts` creates through Clerk.
 * Safe to run again: everything is insert-if-missing.
 *
 *   bun run db:migrate && bun run db:seed-base
 */
import * as fs from "fs";
import path from "path";
import { SEED_TAGS } from "@/scripts/ai-tags/taxonomy";

import { db } from "./client";
import { syncItemSnapshot } from "./item-sync";
import { categories, filterTags, type Category } from "./schema";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");

  const itemCategories = JSON.parse(
    fs.readFileSync(path.join(__dirname, "seed-data/categories.json"), "utf-8"),
  ) as Category[];

  const insertedCategories = await db
    .insert(categories)
    .values(itemCategories)
    .onConflictDoNothing()
    .returning({ id: categories.id });
  console.log(`categories: ${insertedCategories.length} new`);

  const items = await syncItemSnapshot(db);
  console.log(`items: ${items?.inserted ?? 0} new`);

  const insertedTags = await db
    .insert(filterTags)
    .values(
      SEED_TAGS.map((tag, i) => ({
        slug: tag.slug,
        label: tag.label,
        description: tag.description,
        sortOrder: i,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: filterTags.id });
  console.log(`tags: ${insertedTags.length} new`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
