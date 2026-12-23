"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { ChevronDown, LayoutDashboard, LogOut } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useAuthStore } from "@/stores/auth-store";

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  manager: "Manager",
  sales_rep: "Sales rep",
};

type Surface = "dark" | "light";

const SURFACES: Record<
  Surface,
  { trigger: string; avatar: string; chevron: string }
> = {
  // The landing page header. Gold with ink text, the same pair as its main button.
  dark: {
    trigger:
      "hover:bg-white/10 aria-expanded:bg-white/10 focus-visible:outline-white",
    avatar: "bg-brand-accent text-ink",
    chevron: "text-slate-200",
  },
  // The white CRM top bar. The same pair as the primary button.
  light: {
    trigger:
      "hover:bg-slate-100 aria-expanded:bg-slate-100 focus-visible:outline-blue-700",
    avatar: "bg-blue-700 text-white",
    chevron: "text-slate-600",
  },
};

const ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700";
const ITEM_ICON = "h-4 w-4 shrink-0 text-slate-600";

/** Users have no photo, so the avatar is the first letters of the first and last name. */
export function initialsOf(fullName: string, email = ""): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1
      ? [words[0], words[words.length - 1]]
      : [words[0] ?? email.trim()];
  return letters
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

function itemsOf(menu: HTMLElement | null): HTMLElement[] {
  return Array.from(
    menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
  );
}

interface UserMenuProps {
  /** The colour of the bar behind the avatar. */
  surface?: Surface;
  /** Adds a link to the CRM. For pages outside it, such as the landing page. */
  dashboardLink?: boolean;
}

/**
 * The signed-in user's avatar. A click opens a menu with their name, email and role, and "Sign out".
 * It is the only place a bar shows who is signed in. It renders nothing when nobody is.
 */
export function UserMenu({
  surface = "light",
  dashboardLink = false,
}: UserMenuProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Arrow up on the avatar opens the menu on its last item. Every other way opens on the first. */
  const openOnLast = useRef(false);
  const menuId = useId();
  const infoId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const list = itemsOf(menuRef.current);
    (openOnLast.current ? list[list.length - 1] : list[0])?.focus();
    openOnLast.current = false;

    function closeOnOutsidePress(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  if (!user) {
    return null;
  }

  function handleSignOut() {
    setOpen(false);
    logout();
    router.replace("/login");
  }

  function handleTriggerKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openOnLast.current = event.key === "ArrowUp";
      setOpen(true);
    }
  }

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const list = itemsOf(menuRef.current);
    const current = list.indexOf(document.activeElement as HTMLElement);
    const target = {
      ArrowDown: list[(current + 1) % list.length],
      ArrowUp: list[(current - 1 + list.length) % list.length],
      Home: list[0],
      End: list[list.length - 1],
    }[event.key];
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  /** Tab can leave the menu. When the focus lands outside, the menu closes. */
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget as Node | null;
    if (next && !event.currentTarget.contains(next)) {
      setOpen(false);
    }
  }

  const colors = SURFACES[surface];
  const role = ROLE_LABELS[user.role] ?? user.role;
  const name = user.full_name.trim() || user.email;

  return (
    <div ref={rootRef} className="relative" onBlur={handleBlur}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Account menu for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={handleTriggerKey}
        className={`flex items-center gap-1 rounded-full p-1 pr-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${colors.trigger}`}
      >
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${colors.avatar}`}
        >
          {initialsOf(user.full_name, user.email)}
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.75}
          className={`h-4 w-4 motion-safe:transition-transform ${colors.chevron} ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-slate-200 bg-white text-ink shadow-xl shadow-blue-950/10 motion-safe:transition motion-safe:duration-150 motion-safe:starting:scale-95 motion-safe:starting:opacity-0">
          <div id={infoId} className="border-b border-slate-200 px-4 py-3">
            <p className="text-xs font-medium text-slate-600">Signed in as</p>
            <p className="mt-1 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
              {name}
            </p>
            {name === user.email ? null : (
              <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">
                {user.email}
              </p>
            )}
            <div className="mt-2">
              <Badge tone="accent">{role}</Badge>
            </div>
          </div>
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Account"
            aria-describedby={infoId}
            onKeyDown={handleMenuKey}
            className="p-1.5"
          >
            {dashboardLink ? (
              <Link
                href="/overview"
                role="menuitem"
                onClick={() => setOpen(false)}
                className={ITEM}
              >
                <LayoutDashboard
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className={ITEM_ICON}
                />
                Go to dashboard
              </Link>
            ) : null}
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className={ITEM}
            >
              <LogOut
                aria-hidden="true"
                strokeWidth={1.75}
                className={ITEM_ICON}
              />
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
