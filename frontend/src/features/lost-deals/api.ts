import {
  useMutation,
  useQuery,
  useQueryClient,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";

export type Reason = {
  id: number;
  label: string;
  code: string;
  is_active: boolean;
};
export type Deal = {
  id: string;
  lead_id: string | null;
  title: string;
  customer: string | null;
  company: string | null;
  owner: string | null;
  team: string | null;
  source: string | null;
  amount: string | null;
  currency: string;
  stage: string;
  status: "open" | "lost" | "won";
  version: number;
  expected_close_date: string | null;
  reason: string | null;
  lost_reason_id: number | null;
  lost_note: string | null;
  lost_competitor: string | null;
  previous_stage: string | null;
  closed_at: string | null;
  created_at: string;
  incomplete: boolean;
  history?: {
    name: string;
    changed_at: string;
    seconds_in_prev_stage: number | null;
  }[];
};
export type Metrics = {
  count: number;
  lost: number;
  won: number;
  rate: number | null;
  amounts: Record<string, number>;
  days: number | null;
  top: string[];
  teams: string[];
};
export type Group = Metrics & { key: string; name: string };
export type Summary = Metrics & {
  averages: Record<string, number>;
  customers: number;
  missing: number;
  incomplete: number;
};
export type Dashboard = {
  summary: Summary;
  previous: Summary | null;
  groups: Record<string, Group[]>;
  unit: string;
  trend: (Metrics & { date: string })[];
  insights: string[];
};
export type Page = { items: Deal[]; next_cursor: string | null };

export function useReport<T>(path: string) {
  const id = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ["lost-deals", id, path],
    enabled: !!id,
    queryFn: () => apiFetch<T>("/api/v1/" + path),
  });
}
export function useRecords(path: string) {
  const id = useAuthStore((s) => s.user?.id);
  return useInfiniteQuery({
    queryKey: ["lost-deals", id, "records", path],
    enabled: !!id,
    initialPageParam: "",
    getNextPageParam: (page: Page) => page.next_cursor,
    queryFn: ({ pageParam }) =>
      apiFetch<Page>(
        "/api/v1/" +
          path +
          (pageParam ? "&cursor=" + encodeURIComponent(pageParam) : ""),
      ),
  });
}
export function useSave(done?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      path,
      body,
      method = "POST",
    }: {
      path: string;
      body: object;
      method?: string;
    }) => apiFetch("/api/v1/" + path, { body, method }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["lost-deals"] });
      toast.success("Changes saved.");
      done?.();
    },
  });
}
export const input =
  "block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:outline-blue-600";
export function money(value: number | string | null, currency = "BDT") {
  return value === null
    ? "Not recorded"
    : (currency === "BDT" ? "৳" : currency + " ") +
        Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
export function date(value: string | null) {
  return value
    ? new Date(value).toLocaleDateString("en-GB", {
        timeZone: "Asia/Dhaka",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
}
