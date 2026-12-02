/**
 * Stand-in for `@clerk/nextjs/server` (wired in through tsconfig `paths`).
 * Same names the app imports, backed by Cloudflare Access. See identity.ts.
 */
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";

import {
  emailFromHeaders,
  userFromEmail,
  userFromId,
  userFromUsername,
  usernameFromEmail,
  type User,
} from "./identity";

export type { User };

export interface AuthObject {
  userId: string | null;
  sessionId: string | null;
  sessionClaims: Record<string, unknown> | null;
}

/**
 * `AUTH_SINGLE_USER=<username>`: everyone Access lets in is that one account,
 * so the whole team shares one filter library and the owner's filters do not
 * depend on which e-mail they signed in with.
 */
export function userForEmail(
  email: string,
  env: NodeJS.ProcessEnv = process.env,
): User {
  const single = env.AUTH_SINGLE_USER?.trim();
  return single ? userFromUsername(single, email) : userFromEmail(email);
}

export async function currentUser(): Promise<User | null> {
  const email = await emailFromHeaders(await headers());
  return email ? userForEmail(email) : null;
}

async function authImpl(): Promise<AuthObject> {
  const user = await currentUser();
  return {
    userId: user?.id ?? null,
    sessionId: user ? `sess_${user.id}` : null,
    sessionClaims: null,
  };
}

/** `auth.protect()` 404s for anonymous visitors, like Clerk does for pages. */
export const auth = Object.assign(authImpl, {
  protect: async (): Promise<AuthObject & { userId: string }> => {
    const result = await authImpl();
    if (!result.userId) notFound();
    return result as AuthObject & { userId: string };
  },
});

interface UserListParams {
  userId?: string[];
  username?: string[];
  emailAddress?: string[];
  limit?: number;
  offset?: number;
  orderBy?: string;
  query?: string;
}

function createShimClient() {
  return {
    users: {
      async getUser(userId: string): Promise<User> {
        const user = userFromId(userId);
        if (!user) throw new Error(`Unknown user ${userId}`);
        return user;
      },
      async getUserList(
        params: UserListParams = {},
      ): Promise<{ data: User[]; totalCount: number }> {
        const users: User[] = [];
        for (const id of params.userId ?? []) {
          const user = userFromId(id);
          if (user) users.push(user);
        }
        for (const username of params.username ?? []) {
          users.push(userFromUsername(username));
        }
        for (const email of params.emailAddress ?? []) {
          users.push(userFromUsername(usernameFromEmail(email), email));
        }
        const start = params.offset ?? 0;
        const data = users.slice(
          start,
          params.limit ? start + params.limit : undefined,
        );
        return { data, totalCount: data.length };
      },
      async getCount(): Promise<number> {
        return 1;
      },
      // Badges, donations and billing are Clerk metadata upstream. Nothing to
      // keep here: the fork has no donations, subscriptions or boosters.
      async updateUserMetadata(userId: string, _metadata: unknown) {
        return userFromId(userId);
      },
      async createUser(_params: unknown): Promise<User> {
        throw new Error("Users come from Cloudflare Access in this fork");
      },
    },
  };
}

export type ClerkClient = ReturnType<typeof createShimClient>;

const shimClient = createShimClient();

export async function clerkClient(): Promise<ClerkClient> {
  return shimClient;
}

export function createClerkClient(_options?: unknown): ClerkClient {
  return shimClient;
}

/** Access already gates every request at the edge; nothing to do here. */
export function clerkMiddleware() {
  return function middleware(_request: NextRequest) {
    return NextResponse.next();
  };
}

/** Only the Discord user-count webhook names this type; it never fires here. */
export interface WebhookEvent {
  type: string;
  data: Record<string, unknown>;
}
