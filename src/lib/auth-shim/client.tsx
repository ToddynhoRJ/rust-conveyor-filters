"use client";

/**
 * Stand-in for `@clerk/nextjs` (wired in through tsconfig `paths`).
 *
 * The browser asks /api/auth/me who it is once, like Clerk loading its
 * session. Signing in and out happens at Cloudflare Access, not in the app.
 */
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

import type { User as ServerUser } from "./identity";

/**
 * Clerk keeps `unsafeMetadata` (which onboarding tours were seen) on the user.
 * Here it lives in localStorage, per user, behind the same `user.update()`.
 */
export type User = ServerUser & {
  unsafeMetadata: UserUnsafeMetadata & Record<string, unknown>;
  update: (params: { unsafeMetadata?: UserUnsafeMetadata }) => Promise<User>;
};

interface SessionState {
  isLoaded: boolean;
  user: User | null;
}

const SessionContext = createContext<SessionState>({
  isLoaded: false,
  user: null,
});

const LOGOUT_URL = "/cdn-cgi/access/logout";

const metadataKey = (userId: string) => `rcf:unsafe-metadata:${userId}`;

function readStoredMetadata(userId: string): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(metadataKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function ClerkProvider({
  children,
}: {
  children: ReactNode;
  [prop: string]: unknown;
}) {
  const [state, setState] = useState<SessionState>({
    isLoaded: false,
    user: null,
  });

  useEffect(() => {
    let cancelled = false;

    const withUpdate = (
      base: ServerUser,
      metadata: Record<string, unknown>,
    ) => {
      const user: User = {
        ...base,
        unsafeMetadata: metadata,
        update: async ({ unsafeMetadata }) => {
          const next = (unsafeMetadata ?? metadata) as Record<string, unknown>;
          window.localStorage.setItem(
            metadataKey(base.id),
            JSON.stringify(next),
          );
          const updated = withUpdate(base, next);
          if (!cancelled) setState({ isLoaded: true, user: updated });
          return updated;
        },
      };
      return user;
    };

    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { user: null }))
      .then((body: { user: ServerUser | null }) => {
        if (cancelled) return;
        const user = body.user
          ? withUpdate(body.user, readStoredMetadata(body.user.id))
          : null;
        setState({ isLoaded: true, user });
      })
      .catch(() => {
        if (!cancelled) setState({ isLoaded: true, user: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SessionContext.Provider value={state}>{children}</SessionContext.Provider>
  );
}

export function useUser() {
  const { isLoaded, user } = useContext(SessionContext);
  return { isLoaded, isSignedIn: Boolean(user), user };
}

function signOut() {
  window.location.assign(LOGOUT_URL);
  return Promise.resolve();
}

export function useAuth() {
  const { isLoaded, user } = useContext(SessionContext);
  return {
    isLoaded,
    isSignedIn: Boolean(user),
    userId: user?.id ?? null,
    sessionId: user ? `sess_${user.id}` : null,
    getToken: async () => null,
    signOut,
  };
}

export function useClerk() {
  const { isLoaded, user } = useContext(SessionContext);
  return {
    loaded: isLoaded,
    user,
    isSignedIn: Boolean(user),
    openUserProfile: () => {},
    openSignIn: () => window.location.assign("/my-filters"),
    openSignUp: () => window.location.assign("/my-filters"),
    signOut,
  };
}

export function ClerkLoading({ children }: { children?: ReactNode }) {
  const { isLoaded } = useContext(SessionContext);
  return isLoaded ? null : <>{children}</>;
}

export function ClerkLoaded({ children }: { children?: ReactNode }) {
  const { isLoaded } = useContext(SessionContext);
  return isLoaded ? <>{children}</> : null;
}

export function Show({
  when,
  fallback = null,
  children,
}: {
  when: "signed-in" | "signed-out" | ((...args: never[]) => boolean) | object;
  fallback?: ReactNode;
  children?: ReactNode;
}) {
  const { isLoaded, user } = useContext(SessionContext);
  if (!isLoaded) return null;
  const pass =
    when === "signed-in"
      ? Boolean(user)
      : when === "signed-out"
        ? !user
        : // Plans and permissions are Clerk billing; nobody has them here.
          false;
  return <>{pass ? children : fallback}</>;
}

type AuthButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  mode?: string;
  fallbackRedirectUrl?: string;
  forceRedirectUrl?: string;
  signUpFallbackRedirectUrl?: string;
  signUpForceRedirectUrl?: string;
  signInFallbackRedirectUrl?: string;
  signInForceRedirectUrl?: string;
  initialValues?: unknown;
  oauthFlow?: string;
  unsafeMetadata?: unknown;
};

const CLERK_BUTTON_OPTIONS = [
  "mode",
  "fallbackRedirectUrl",
  "forceRedirectUrl",
  "signUpFallbackRedirectUrl",
  "signUpForceRedirectUrl",
  "signInFallbackRedirectUrl",
  "signInForceRedirectUrl",
  "initialValues",
  "oauthFlow",
  "unsafeMetadata",
];

function authButton(label: string, displayName: string) {
  const Component = forwardRef<HTMLButtonElement, AuthButtonProps>(
    function AuthButton({ children, onClick, ...props }, ref) {
      const domProps = Object.fromEntries(
        Object.entries(props).filter(
          ([key]) => !CLERK_BUTTON_OPTIONS.includes(key),
        ),
      );
      return (
        <button
          ref={ref}
          type='button'
          {...domProps}
          onClick={(event) => {
            onClick?.(event);
            // Access already decided who this is; reloading /my-filters
            // walks the visitor through its login if they have none.
            if (!event.defaultPrevented) window.location.assign("/my-filters");
          }}
        >
          {children ?? label}
        </button>
      );
    },
  );
  Component.displayName = displayName;
  return Component;
}

export const SignInButton = authButton("Sign in", "SignInButton");
export const SignUpButton = authButton("Sign up", "SignUpButton");

function UserButtonRoot({
  className,
}: {
  className?: string;
  children?: ReactNode;
  [prop: string]: unknown;
}) {
  const { user } = useContext(SessionContext);
  if (!user) return null;
  const initial = (user.username ?? "?").charAt(0).toUpperCase();
  return (
    <a
      href={LOGOUT_URL}
      title={`${user.primaryEmailAddress?.emailAddress ?? user.username} (sair)`}
      className={
        className ??
        "flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
      }
    >
      {initial}
    </a>
  );
}

const Nothing = (_props: Record<string, unknown>) => null;

export const UserButton = Object.assign(UserButtonRoot, {
  MenuItems: Nothing,
  Link: Nothing,
  Action: Nothing,
});

export function SignIn(_props: Record<string, unknown>) {
  return (
    <p className='text-center text-sm text-muted-foreground'>
      O login deste site é feito pelo Cloudflare Access.{" "}
      <a className='underline' href='/my-filters'>
        Ir para Meus filtros
      </a>
    </p>
  );
}

export const PricingTable = Nothing;
