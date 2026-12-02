/**
 * Writes a kit's filters into one account, in the kit's folders.
 * Safe to run again: a filter the kit already wrote (found by the
 * [kit:<id>/<slug>] marker at the end of its description) is left alone,
 * unless --update, which rewrites its name, icon, description, folder and
 * entries. Filters the kit didn't write are never touched.
 *
 *   bun run kit:apply <kit> <username> [--update] [--dry-run]
 *   bun run kit:apply rivals toddy
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { db } from "@/db/client";
import { and, desc, eq, isNull, like } from "drizzle-orm";

import { userIdFromUsername } from "@/lib/auth-shim/identity";
import { KITS } from "@/lib/kits";
import {
  GAME_CATEGORIES,
  kitDescription,
  kitMarker,
  placedFilters,
  validateKit,
} from "@/lib/kits/kit";
import {
  filterItems,
  filters,
  items,
  subCategories,
  userCategories,
} from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function main() {
  const [kitName, username] = process.argv
    .slice(2)
    .filter((a) => !a.startsWith("--"));
  const update = process.argv.includes("--update");
  const dryRun = process.argv.includes("--dry-run");
  const kit = KITS[kitName as keyof typeof KITS];
  if (!kit || !username) {
    throw new Error(
      `usage: kit:apply <${Object.keys(KITS).join("|")}> <username> [--update] [--dry-run]`,
    );
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const userId = userIdFromUsername(username);

  const itemRows = await db
    .select({
      id: items.id,
      shortname: items.shortname,
      insertable: items.insertable,
    })
    .from(items);
  const itemId = new Map(itemRows.map((r) => [r.shortname, r.id]));
  const iconDir = path.join(process.cwd(), "public", "items", "full");
  const problems = validateKit(kit, {
    insertable: new Set(
      itemRows.filter((r) => r.insertable).map((r) => r.shortname),
    ),
    icons: new Set(
      itemRows
        .map((r) => r.shortname)
        .filter((s) => existsSync(path.join(iconDir, `${s}.webp`))),
    ),
  });
  if (problems.length) {
    throw new Error(
      `kit "${kit.id}" has problems:\n  ${problems.join("\n  ")}`,
    );
  }

  const existing = await db
    .select({ id: filters.id, description: filters.description })
    .from(filters)
    .where(
      and(
        eq(filters.authorId, userId),
        like(filters.description, `%[kit:${kit.id}/%]`),
      ),
    );
  const bySlug = new Map<string, number>();
  for (const row of existing) {
    const slug = row.description?.match(/\[kit:[^/\]]+\/([^\]]+)\]$/)?.[1];
    if (slug) bySlug.set(slug, row.id);
  }

  const placed = placedFilters(kit);
  const created = placed.filter((p) => !bySlug.has(p.filter.slug));
  const kept = placed.filter((p) => bySlug.has(p.filter.slug));
  console.log(
    `kit ${kit.id} -> ${userId}: ${created.length} new, ${kept.length} already there` +
      (update ? " (updating them)" : ""),
  );
  if (dryRun) {
    for (const p of placed) {
      const where = [p.folder ?? "(first page)", p.subfolder]
        .filter(Boolean)
        .join(" > ");
      const state = bySlug.has(p.filter.slug)
        ? update
          ? "update"
          : "keep"
        : "new";
      console.log(
        `  ${state.padEnd(6)} ${where} : ${p.filter.name} (${p.filter.entries.length})`,
      );
    }
    return;
  }

  await db.transaction(async (tx) => {
    const folderIds = new Map<string, number>();
    for (const folder of kit.folders) {
      if (!folder.name) continue;
      const id = await folderId(tx, userId, folder.name);
      folderIds.set(folder.name, id);
      for (const sub of folder.subfolders ?? []) {
        folderIds.set(
          `${folder.name}/${sub.name}`,
          await subfolderId(tx, userId, id, sub.name),
        );
      }
    }

    for (const p of placed) {
      const existingId = bySlug.get(p.filter.slug);
      if (existingId && !update) continue;
      const categoryId = p.folder ? folderIds.get(p.folder)! : null;
      const subCategoryId =
        p.folder && p.subfolder
          ? folderIds.get(`${p.folder}/${p.subfolder}`)!
          : null;
      const values = {
        name: p.filter.name,
        description: kitDescription(kit, p.filter),
        imagePath: p.filter.image,
        categoryId,
        subCategoryId,
        outputContainerId: p.filter.container
          ? (itemId.get(p.filter.container) ?? null)
          : null,
      };

      let id = existingId;
      if (id) {
        await tx
          .update(filters)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(filters.id, id));
        await tx.delete(filterItems).where(eq(filterItems.filterId, id));
      } else {
        const [last] = await tx
          .select({ order: filters.order })
          .from(filters)
          .where(
            and(
              eq(filters.authorId, userId),
              categoryId === null
                ? isNull(filters.categoryId)
                : eq(filters.categoryId, categoryId),
              subCategoryId === null
                ? isNull(filters.subCategoryId)
                : eq(filters.subCategoryId, subCategoryId),
            ),
          )
          .orderBy(desc(filters.order))
          .limit(1);
        const [row] = await tx
          .insert(filters)
          .values({
            ...values,
            authorId: userId,
            isPublic: false,
            order: last ? last.order + 1 : 0,
          })
          .returning({ id: filters.id });
        id = row.id;
      }

      await tx.insert(filterItems).values(
        p.filter.entries.map((entry, position) => ({
          filterId: id!,
          itemId: "item" in entry ? itemId.get(entry.item)! : null,
          categoryId:
            "category" in entry ? GAME_CATEGORIES[entry.category] : null,
          max: entry.max ?? 0,
          buffer: entry.buffer ?? 0,
          min: entry.min ?? 0,
          position,
        })),
      );
      console.log(
        `  ${existingId ? "updated" : "added  "} ${kitMarker(kit, p.filter)} ${p.filter.name}`,
      );
    }
  });
}

async function folderId(tx: Tx, userId: string, name: string) {
  const [found] = await tx
    .select({ id: userCategories.id })
    .from(userCategories)
    .where(
      and(eq(userCategories.userId, userId), eq(userCategories.name, name)),
    );
  if (found) return found.id;
  const [last] = await tx
    .select({ order: userCategories.order })
    .from(userCategories)
    .where(eq(userCategories.userId, userId))
    .orderBy(desc(userCategories.order))
    .limit(1);
  const [row] = await tx
    .insert(userCategories)
    .values({ name, userId, order: last ? last.order + 1 : 0 })
    .returning({ id: userCategories.id });
  return row.id;
}

async function subfolderId(
  tx: Tx,
  userId: string,
  parentId: number,
  name: string,
) {
  const [found] = await tx
    .select({ id: subCategories.id })
    .from(subCategories)
    .where(
      and(eq(subCategories.parentId, parentId), eq(subCategories.name, name)),
    );
  if (found) return found.id;
  const [last] = await tx
    .select({ order: subCategories.order })
    .from(subCategories)
    .where(eq(subCategories.parentId, parentId))
    .orderBy(desc(subCategories.order))
    .limit(1);
  const [row] = await tx
    .insert(subCategories)
    .values({ name, userId, parentId, order: last ? last.order + 1 : 0 })
    .returning({ id: subCategories.id });
  return row.id;
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
