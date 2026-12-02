import { currentUser } from "@clerk/nextjs/server";

export const dynamic = "force-dynamic";

/** Who the browser is, for the auth shim's client side. */
export async function GET() {
  const user = await currentUser();
  return Response.json(
    { user },
    { headers: { "cache-control": "private, no-store" } },
  );
}
