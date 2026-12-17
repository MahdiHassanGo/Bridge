import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-sm font-semibold text-white">
          B
        </span>
        <span className="text-lg font-semibold tracking-tight text-slate-900">
          Bridge CRM
        </span>
      </div>
      <Card className="w-full max-w-md">{children}</Card>
    </div>
  );
}
