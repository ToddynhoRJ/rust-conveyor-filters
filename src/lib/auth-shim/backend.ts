/**
 * Stand-in for `@clerk/backend` (wired in through tsconfig `paths`). Only the
 * Discord bot and the booster sync import it; neither runs in the fork.
 */
export { createClerkClient, type ClerkClient } from "./server";
export type { User } from "./identity";
