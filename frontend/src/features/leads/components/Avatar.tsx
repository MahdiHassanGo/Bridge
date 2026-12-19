import { initials } from "@/features/leads/format";

/** Decorative initials. The full name is always shown next to it, so it is hidden from screen readers. */
export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-base font-medium text-blue-700"
    >
      {initials(name)}
    </span>
  );
}
