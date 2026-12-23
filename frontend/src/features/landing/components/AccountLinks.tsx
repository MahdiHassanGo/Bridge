"use client";

import Link from "next/link";
import { UserMenu } from "@/components/layout/UserMenu";
import { useAuthStore } from "@/stores/auth-store";

/** Signed in means a saved token with its user. The CRM checks the token itself when it opens. */
function useSignedIn() {
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const signedIn = useAuthStore((state) => Boolean(state.token && state.user));
  return { hasHydrated, signedIn };
}

/**
 * The account corner of the header: "Sign in" for a visitor, the avatar menu for a signed-in user.
 * The page is built on the server, which cannot know who is signed in. So the corner stays empty,
 * at a fixed size, until the browser has read the saved session. That way "Sign in" never shows
 * first and then swaps to the avatar. Without JavaScript, the link is always there.
 */
export function HeaderAccount({ linkClassName }: { linkClassName: string }) {
  const { hasHydrated, signedIn } = useSignedIn();
  const signIn = (
    <Link href="/login" className={linkClassName}>
      Sign in
    </Link>
  );

  return (
    // As wide as the avatar button, the wider of the two, so the links beside it never move.
    <div className="flex h-11 min-w-[4.125rem] items-center justify-end">
      {!hasHydrated ? (
        <noscript>{signIn}</noscript>
      ) : (
        <div className="motion-safe:transition-opacity motion-safe:duration-200 motion-safe:starting:opacity-0">
          {signedIn ? <UserMenu surface="dark" dashboardLink /> : signIn}
        </div>
      )}
    </div>
  );
}

/** The footer link: "Sign in" for a visitor, a link to the CRM for a signed-in user. */
export function FooterAccountLink({ className }: { className: string }) {
  const { hasHydrated, signedIn } = useSignedIn();
  return hasHydrated && signedIn ? (
    <Link href="/overview" className={className}>
      Go to dashboard
    </Link>
  ) : (
    <Link href="/login" className={className}>
      Sign in
    </Link>
  );
}
