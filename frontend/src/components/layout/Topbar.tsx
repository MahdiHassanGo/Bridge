"use client";

import { Menu } from "lucide-react";
import { UserMenu } from "@/components/layout/UserMenu";
import { Logo } from "@/components/ui/Logo";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { useUiStore } from "@/stores/ui-store";

export function Topbar() {
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);

  return (
    <header className="flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>
        {/* The sidebar is closed on small screens, so the logo moves up here. */}
        <Logo className="lg:hidden" />
        <span className="hidden truncate text-sm font-medium text-slate-600 md:inline">
          Team Lobsters workspace
        </span>
      </div>

      {/* Notification bell + user menu live together on the right side of the bar. */}
      <div className="flex items-center gap-2">
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  );
}
