import { UserRound } from "lucide-react";

/** Placeholder picture. Contacts have no photo, and the full name is always shown next to it. */
export function Avatar() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500"
    >
      <UserRound className="h-6 w-6" strokeWidth={1.5} />
    </span>
  );
}
