"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ApiError, API_BASE_URL } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";
import { Details, ManageReasons, Modal, Picker } from "./DealForms";
import { Overview, Performance } from "./Charts";
import {
  input,
  date,
  money,
  type Dashboard,
  type Reason,
  useReport,
  useRecords,
} from "./api";

const ranges = [
  "Last 7 days",
  "Last 30 days",
  "Last 90 days",
  "This month",
  "Last month",
  "All time",
  "Custom",
];
const names: Record<string, string> = {
  owner: "Sales rep",
  team: "Team",
  reason: "Loss reason",
  source: "Lead source",
  competitor: "Competitor",
  stage: "Previous stage",
  currency: "Currency",
};
export function reportQuery(search: string) {
  const params = new URLSearchParams(search);
  params.delete("cursor");
  params.delete("limit");
  const period = params.get("period");
  const range = period && ranges.includes(period) ? period : ranges[2];
  params.delete("period");
  params.delete("tab");
  if (range !== "Custom") {
    params.delete("start");
    params.delete("end");
    if (range !== "All time") {
      const today = new Date(Date.now() + 6 * 3600000);
      const start = new Date(today);
      if (range === "This month") start.setUTCDate(1);
      else if (range === "Last month") {
        today.setUTCDate(0);
        start.setTime(today.getTime());
        start.setUTCDate(1);
      } else
        start.setUTCDate(
          start.getUTCDate() - Number(range.split(" ")[1] || 90) + 1,
        );
      params.set("start", start.toISOString().slice(0, 10));
      params.set("end", today.toISOString().slice(0, 10));
    }
  }
  return params.toString();
}
function Records({ query }: { query: string }) {
  const records = useRecords("lost-deals?" + query);
  const [selected, setSelected] = useState("");
  if (records.error)
    return (
      <Button onClick={() => records.refetch()}>Retry loading records</Button>
    );
  if (records.isPending)
    return <div className="h-40 animate-pulse bg-slate-100" />;
  if (!records.data.pages[0].items.length)
    return <p>No matching deals found.</p>;
  return (
    <div className="min-w-0 overflow-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="hidden bg-slate-50 text-xs text-slate-600 md:table-header-group">
          <tr>
            {[
              "Deal / customer",
              "Amount",
              "Reason",
              "Competitor",
              "Previous stage",
              "Owner",
              "Lost date",
            ].map((h) => (
              <th key={h} className="p-3">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.data.pages
            .flatMap((p) => p.items)
            .map((d) => (
              <tr
                key={d.id}
                onClick={() => setSelected(d.id)}
                className="grid cursor-pointer gap-1 border-b border-slate-100 p-4 hover:bg-slate-100 md:table-row"
              >
                <td className="min-w-48 md:p-3">
                  <button className="text-left font-semibold text-blue-700">
                    {d.title}
                  </button>
                  <span className="block text-xs text-slate-500">
                    {d.customer}
                  </span>
                  {d.incomplete && (
                    <span className="text-xs text-amber-700">Incomplete</span>
                  )}
                </td>
                <td className="whitespace-nowrap md:p-3">
                  {money(d.amount, d.currency)}
                </td>
                <td className="md:p-3">
                  <span className="rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-800">
                    {d.reason}
                  </span>
                </td>
                {[
                  ["Competitor", d.lost_competitor],
                  ["Stage", d.previous_stage],
                  ["Owner", d.owner ?? "Unassigned"],
                  ["Lost", date(d.closed_at)],
                ].map(([label, v]) => (
                  <td className="md:p-3" key={label}>
                    <span className="md:hidden">{label} · </span>
                    {v || "Not recorded"}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      {records.hasNextPage && (
        <Button
          variant="ghost"
          isLoading={records.isFetchingNextPage}
          onClick={() => records.fetchNextPage()}
        >
          Load more
        </Button>
      )}
      {selected && <Details id={selected} close={() => setSelected("")} />}
    </div>
  );
}
function Search({
  initial,
  change,
}: {
  initial: string;
  change: (value: string) => void;
}) {
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial]);
  useEffect(() => {
    if (initial === text) return;
    const id = setTimeout(() => change(text), 350);
    return () => clearTimeout(id);
  }, [text, initial, change]);
  return (
    <input
      aria-label="Search"
      className={input + " max-w-xs"}
      value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder="Search deals, customers, competitors"
      maxLength={200}
    />
  );
}
export default function LostDashboard() {
  const user = useAuthStore((s) => s.user);
  const search = useSearchParams();
  const params = new URLSearchParams(search.toString());
  const tab = search.get("tab") || "Overview";
  const query = reportQuery(search.toString());
  const report = useReport<Dashboard>("lost-deals/dashboard?" + query);
  const reasons = useReport<Reason[]>("lost-deals/reasons");
  const options =
    useReport<Record<string, Record<string, string>>>("lost-deals/filters");
  const [modal, setModal] = useState("");
  const [exporting, setExporting] = useState(false);
  const close = () => setModal("");
  const rep = user?.role === "sales_rep";
  const choices = {
    ...options.data,
    reason: Object.fromEntries(
      (reasons.data ?? []).map((r) => [r.code, r.label]),
    ),
  } as Record<string, Record<string, string>>;
  function apply(values: URLSearchParams) {
    window.history.replaceState(null, "", "?" + values.toString());
    close();
  }
  function update(k: string, v: string) {
    if (v) params.set(k, v);
    else params.delete(k);
    apply(params);
  }
  function drill(k: string, v: string) {
    params.set("tab", "Lost Deals");
    if (k === "bucket") {
      const bounds = new URLSearchParams(query);
      const end = new Date(v);
      const unit = report.data?.unit;
      if (unit === "month") end.setUTCMonth(end.getUTCMonth() + 1, 0);
      if (unit === "week") end.setUTCDate(end.getUTCDate() + 6);
      const until = end.toISOString().slice(0, 10);
      const start = bounds.get("start") || v;
      const finish = bounds.get("end") || until;
      params.set("start", start > v ? start : v);
      params.set("end", finish < until ? finish : until);
      update("period", "Custom");
      return;
    }
    if (k === "competitor") params.set("reason", "competitor");
    update(k, v);
  }
  async function download() {
    setExporting(true);
    try {
      const res = await fetch(
        API_BASE_URL + "/api/v1/lost-deals/export?" + query,
        {
          headers: { Authorization: "Bearer " + useAuthStore.getState().token },
        },
      );
      if (!res.ok) throw new ApiError(res.status, "Export failed");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download =
        "bridge-lost-deals-" +
        new Date(Date.now() + 21600000).toISOString().slice(0, 10) +
        ".csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      toast.error("Export failed. Try again.");
    } finally {
      setExporting(false);
    }
  }
  const current = search.get("period") || ranges[2];
  const active = [...params].filter(
    ([k]) => !["tab", "period", "q"].includes(k),
  );
  return (
    <div className="flex min-w-0 flex-col gap-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          Lost Deal Analysis
        </h1>
        <div className="flex flex-wrap gap-2">
          {user?.role === "admin" && (
            <Button variant="ghost" onClick={() => setModal("reasons")}>
              Manage reasons
            </Button>
          )}
          <Button variant="secondary" isLoading={exporting} onClick={download}>
            <Download size={16} />
            {exporting ? "Exporting…" : "Export CSV"}
          </Button>
          <Button onClick={() => setModal("record")}>Record loss</Button>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={input + " max-w-44"}
          aria-label="Period"
          value={current}
          onChange={(e) => {
            if (e.target.value === "Custom") {
              setModal("dates");
              return;
            }
            params.delete("start");
            params.delete("end");
            update("period", e.target.value);
          }}
        >
          {ranges.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <Search
          initial={search.get("q") || ""}
          change={(v) => update("q", v)}
        />
        <Button variant="secondary" onClick={() => setModal("filters")}>
          <SlidersHorizontal size={16} />
          Filters {active.length || ""}
        </Button>
        <Button variant="ghost" onClick={() => apply(new URLSearchParams())}>
          Reset
        </Button>
        {active.map(([k, v]) => (
          <button
            key={k + v}
            className="rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-800"
            onClick={() => {
              if (k === "start" || k === "end") {
                setModal("dates");
                return;
              }
              params.delete(k, v);
              apply(params);
            }}
          >
            {names[k] || k} · {choices[k]?.[v] || v}{" "}
            {k === "start" || k === "end" ? "" : "×"}
          </button>
        ))}
      </div>
      <nav className="flex gap-5 border-b border-slate-200 text-sm">
        {["Overview", "Performance", "Lost Deals"].map((t) => (
          <button
            key={t}
            className={
              "border-b-2 pb-3 font-medium " +
              (t === tab
                ? "border-blue-700 text-blue-700"
                : "border-transparent text-slate-500")
            }
            onClick={() => update("tab", t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Lost Deals" ? (
        <Records key={query} query={query} />
      ) : report.isPending ? (
        <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
      ) : report.error ? (
        <div role="alert">
          {report.error.message}{" "}
          <Button onClick={() => report.refetch()}>Retry</Button>
        </div>
      ) : (
        <>
          {!report.data.summary.count && (
            <p>No matching losses in this period.</p>
          )}
          {tab === "Performance" ? (
            <Performance data={report.data} drill={drill} rep={rep} />
          ) : (
            <Overview data={report.data} drill={drill} />
          )}
        </>
      )}
      {modal === "record" && <Picker close={close} />}
      {modal === "reasons" && <ManageReasons close={close} />}
      {modal === "dates" && (
        <Modal title="Custom date range" close={close}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              for (const k of ["start", "end"])
                params.set(k, String(fields.get(k)));
              update("period", "Custom");
            }}
          >
            {["start", "end"].map((k) => (
              <label className="block capitalize" key={k}>
                {k}
                <input
                  className={input}
                  type="date"
                  name={k}
                  required
                  defaultValue={params.get(k) || ""}
                />
              </label>
            ))}
            <Button>Apply dates</Button>
          </form>
        </Modal>
      )}
      {modal === "filters" && (
        <Modal title="Filter lost deals" drawer close={close}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              for (const k of [
                ...Object.keys(names),
                "minimum",
                "maximum",
                "completeness",
              ]) {
                params.delete(k);
                for (const v of fields.getAll(k))
                  if (v) params.append(k, String(v));
              }
              apply(params);
            }}
          >
            {Object.entries(names)
              .filter(([k]) => !rep || !["owner", "team"].includes(k))
              .map(([k, label]) => (
                <fieldset key={k}>
                  <legend className="mb-1 font-semibold">{label}</legend>
                  <div className="grid max-h-40 gap-2 overflow-auto sm:grid-cols-2">
                    {Object.entries(choices[k] || {}).map(([v, name]) => (
                      <label
                        className="flex items-center gap-2 break-all"
                        key={v}
                      >
                        <input
                          type="checkbox"
                          name={k}
                          value={v}
                          defaultChecked={params.getAll(k).includes(v)}
                        />
                        {name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            <div className="flex gap-2">
              {["minimum", "maximum"].map((k) => (
                <label key={k} className="capitalize">
                  {k} amount
                  <input
                    name={k}
                    className={input}
                    type="number"
                    min={0}
                    step=".01"
                    defaultValue={params.get(k) || ""}
                  />
                </label>
              ))}
            </div>
            <label className="block">
              Data completeness
              <select
                className={input}
                name="completeness"
                defaultValue={params.get("completeness") || ""}
              >
                <option value="">All</option>
                <option value="complete">Complete</option>
                <option value="incomplete">Incomplete</option>
              </select>
            </label>
            <Button disabled={options.isPending || reasons.isPending}>
              Apply filters
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
