"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  TrendingDown,
  Bot,
  CalendarClock,
  FileSpreadsheet,
  Kanban,
  LayoutDashboard,
  MessageSquare,
  MessageSquarePlus,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useUiStore } from "@/stores/ui-store";

const NAV_ITEMS = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "Leads & Contacts", icon: Users },
  { href: "/leads/capture", label: "Chat-to-Lead", icon: MessageSquarePlus },
  { href: "/pipeline", label: "Sales Pipeline", icon: Kanban },
  { href: "/todays-plan", label: "Today's Plan", icon: Sparkles },
  { href: "/follow-ups", label: "Follow-Ups", icon: CalendarClock },
  { href: "/communications", label: "Communications", icon: MessageSquare },
  { href: "/quotations", label: "Quotations", icon: FileSpreadsheet },
  { href: "/lost-deals", label: "Lost Deals", icon: TrendingDown },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/assistant", label: "CRM Assistant", icon: Bot },
] as const;

export function Sidebar() {
  const pathname = usePathname();
  const sidebarOpen = useUiStore((state) => state.sidebarOpen);
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen);

  return (
    <>
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link
            href="/overview"
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-slate-900"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-700 text-xs font-semibold text-white">
              B
            </span>
            <span>Bridge CRM</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary">
          <p className="mb-2 px-2.5 text-xs font-medium text-slate-500">
            Workspace
          </p>
          <ul className="flex flex-col gap-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== "/leads" && pathname.startsWith(`${item.href}/`));

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${
                      isActive
                        ? "bg-slate-100 font-medium text-slate-900"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-blue-700" : "text-slate-500"
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
