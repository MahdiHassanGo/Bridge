"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

interface HealthResponse {
  status: string;
  database: string;
}

const FEATURE_BRANCHES = [
  { name: "Lead & Contact Management", branch: "feature/lead-management", route: "/leads" },
  { name: "Chat-to-Lead (Bangla / Banglish)", branch: "feature/chat-to-lead", route: "/leads/capture" },
  { name: "Visual Sales Pipeline", branch: "feature/sales-pipeline", route: "/pipeline" },
  { name: "Today's Plan", branch: "feature/todays-plan", route: "/todays-plan" },
  { name: "Follow-Up & Task Engine", branch: "feature/follow-up-engine", route: "/follow-ups" },
  { name: "Quotations & Proposals", branch: "feature/quotation-generator", route: "/quotations" },
  { name: "Lost Deal Analysis", branch: "Tahsan", route: "/lost-deals" },
  { name: "Sales Analytics", branch: "feature/sales-analytics", route: "/analytics" },
  { name: "CRM AI Assistant", branch: "feature/ai-chatbot", route: "/assistant" },
] as const;

export default function OverviewPage() {
  const user = useAuthStore((state) => state.user);
  const healthQuery = useQuery({
    queryKey: ["system", "health"],
    queryFn: () => apiFetch<HealthResponse>("/health", { skipAuth: true }),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Overview
        </h1>
        <p className="text-sm text-slate-600">
          Core authentication and workspace shell ready for module integration
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs font-medium text-slate-500">Signed-in user</p>
          <p className="mt-1.5 text-lg font-medium text-slate-900">
            {user?.full_name ?? "—"}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500">
            {user?.email ?? ""}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Assigned role</p>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone="accent">{user?.role ?? "sales_rep"}</Badge>
            <span className="text-xs text-slate-500">RBAC active</span>
          </div>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Backend & database</p>
          <div className="mt-2 flex items-center gap-2">
            {healthQuery.isLoading ? (
              <Badge tone="neutral">Checking...</Badge>
            ) : healthQuery.isError ? (
              <Badge tone="warning">Unavailable</Badge>
            ) : (
              <Badge tone="success">
                API {healthQuery.data?.status} · DB {healthQuery.data?.database}
              </Badge>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-medium text-slate-900">
              Module integration map
            </h2>
            <p className="text-sm text-slate-600">
              Teammate routes wired into the navigation sidebar
            </p>
          </div>
          <Badge tone="neutral">Core initialized</Badge>
        </div>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {FEATURE_BRANCHES.map((item) => (
            <div
              key={item.branch}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-medium text-slate-800">{item.route === "/lost-deals" ? <Link href={item.route} className="text-blue-700">{item.name}</Link> : item.name}</p>
                <p className="font-mono text-xs text-slate-500">{item.route}</p>
              </div>
              <span className="font-mono text-xs text-slate-600">
                {item.branch}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
