import { getFiltersWithItems } from "@/data/filters";
import { getUserCategoryHierarchy } from "@/data/user-categories";
import { auth } from "@clerk/nextjs/server";

import { toDeckTree } from "@/lib/stream-deck/from-filters";
import { buildStreamDeckProfile } from "@/lib/stream-deck/profile";
import { renderButton } from "@/lib/stream-deck/render-button";
import { createStoredZip } from "@/lib/stream-deck/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The signed-in user's filters as a Stream Deck profile: double-click the
 * download and Stream Deck imports it. Categories become folders.
 */
export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return new Response("Unauthorized", { status: 401 });
  }

  const [categories, filters] = await Promise.all([
    getUserCategoryHierarchy(userId),
    getFiltersWithItems(userId),
  ]);
  const tree = toDeckTree(categories, filters);
  if (!tree.filters.length && !tree.folders.length) {
    return new Response("No filters to export yet", { status: 404 });
  }

  const date = new Date().toISOString().slice(0, 10);
  const entries = await buildStreamDeckProfile(tree, {
    name: `Filtros Rust (${date})`,
    renderButton,
  });

  return new Response(Buffer.from(createStoredZip(entries)), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="Filtros-Rust-${date}.streamDeckProfile"`,
      "cache-control": "private, no-store",
    },
  });
}
