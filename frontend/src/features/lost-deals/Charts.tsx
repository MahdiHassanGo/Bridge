import { useState } from "react";
import {
  LineChart,
  Line,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts";
import { Card } from "@/components/ui/Card";
import { money, type Group, type Dashboard, type Summary } from "./api";
import {
  ArrowDownRight,
  Users,
  Wallet,
  Percent,
  Clock,
  Coins,
} from "lucide-react";

type Drill = (key: string, value: string) => void;
function amounts(values: Record<string, number>) {
  return (
    Object.entries(values)
      .map(([code, n]) => money(n, code))
      .join(" · ") || "—"
  );
}
export function Kpis({ data }: { data: Dashboard }) {
  const s = data.summary;
  const prev = data.previous;
  // When the earlier period has no closed deals, one line under the cards says so, instead of one line per card.
  const hasComparison = Boolean(prev && prev.lost + prev.won);
  const cards = [
    ["Lost deals", ArrowDownRight, "count"],
    ["Customers with lost deals", Users, "customers"],
    ["Lost opportunity value", Wallet, "amounts"],
    ["Overall loss rate", Percent, "rate"],
    ["Average lost value", Coins, "averages"],
    ["Average time to loss", Clock, "days"],
  ] as const;
  function display(summary: Summary, key: (typeof cards)[number][2]) {
    const value = summary[key];
    if (value === null) return "—";
    if (typeof value === "object") return amounts(value);
    return value + (key === "rate" ? "%" : key === "days" ? " days" : "");
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(([label, Icon, key]) => {
        const comparison =
          prev && hasComparison
            ? key === "rate" && prev.rate !== null && s.rate !== null
              ? (s.rate - prev.rate).toFixed(1) + " pp vs prior period"
              : "Previously " + display(prev, key)
            : null;
        return (
          <Card key={key} className="min-w-0">
            <div className="flex items-center justify-between text-sm font-medium text-slate-600">
              {label}
              <Icon
                size={18}
                className={key === "count" ? "text-rose-600" : "text-blue-700"}
              />
            </div>
            <p className="my-2 break-words text-2xl font-semibold tracking-tight tabular-nums">
              {display(s, key)}
            </p>
            <div className="text-xs text-slate-500">
              {key === "rate" && (
                <p title="Overall rate excludes loss-only filters">
                  {s.lost} lost / {s.lost + s.won} closed
                </p>
              )}
              {key === "amounts" && s.missing > 0 && (
                <p>{s.missing} unknown amounts</p>
              )}
              {comparison}
            </div>
          </Card>
        );
      })}
      {prev && !hasComparison ? (
        <p className="col-span-full text-xs text-slate-500">
          No earlier period to compare these numbers with.
        </p>
      ) : null}
    </div>
  );
}
function Trend({ data, drill }: { data: Dashboard; drill: Drill }) {
  const [metric, setMetric] = useState("count");
  const currencies = Object.keys(data.summary.amounts);
  const points = data.trend.map((row) => ({
    ...row,
    value:
      metric === "count"
        ? row.count
        : metric === "rate"
          ? row.rate
          : (row.amounts[metric] ?? 0),
  }));
  return (
    <Card className="min-w-0">
      <div className="mb-5 flex flex-wrap justify-between gap-2">
        <h2 className="font-semibold">
          Loss trend{" "}
          <span className="text-xs font-normal text-slate-500">
            by {data.unit}
          </span>
        </h2>
        <select
          className="rounded-lg border border-field bg-white px-2 py-1 text-sm text-blue-700"
          aria-label="Trend metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          <option value="count">Lost deals</option>
          <option value="rate">Overall rate (%)</option>
          {currencies.map((c) => (
            <option key={c} value={c}>
              Value ({c})
            </option>
          ))}
        </select>
      </div>
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ right: 18, top: 8 }}
            className="cursor-pointer"
            onClick={({ activeLabel }) => {
              if (activeLabel) drill("bucket", String(activeLabel));
            }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--bridge-line)"
              strokeDasharray="4 4"
            />
            <XAxis
              dataKey="date"
              tickFormatter={(v) =>
                data.unit === "month" ? v.slice(0, 7) : v.slice(5)
              }
              tick={{ fontSize: 11 }}
              minTickGap={20}
            />
            <YAxis
              width={45}
              tick={{ fontSize: 11 }}
              tickFormatter={(v) =>
                new Intl.NumberFormat("en", { notation: "compact" }).format(v)
              }
            />
            <Tooltip />
            <Line
              dataKey="value"
              name={metric}
              type="linear"
              stroke="var(--bridge-primary)"
              strokeWidth={2.5}
              dot={{ r: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
function Breakdown({
  items = [],
  label,
  field,
  drill,
}: {
  items?: Group[];
  label: string;
  field: string;
  drill: Drill;
}) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return (
    <Card>
      <h2 className="mb-4 font-semibold">{label}</h2>
      <div className="max-h-72 space-y-3 overflow-auto">
        {!items.length && (
          <p className="text-sm text-slate-500">No matching losses</p>
        )}
        {items.map((r) => (
          <button
            type="button"
            key={r.key}
            title={amounts(r.amounts)}
            className="block w-full text-left text-sm hover:text-blue-700"
            onClick={() => drill(field, r.key)}
          >
            <span className="flex justify-between gap-2">
              <span className="break-all">{r.name}</span>
              <span className="shrink-0 tabular-nums">
                {r.count} · {((r.count * 100) / total).toFixed(1)}%
              </span>
            </span>
            <span className="mt-1 block h-2 rounded-full bg-slate-100">
              <span
                className={
                  "block h-2 rounded-full " +
                  (field === "reason" ? "bg-rose-500" : "bg-blue-600")
                }
                style={{ width: (r.count * 100) / items[0].count + "%" }}
              />
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
export function Overview({ data, drill }: { data: Dashboard; drill: Drill }) {
  return (
    <>
      <Kpis data={data} />
      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-950">
        {data.insights.join(" ")}{" "}
        <button
          className="font-semibold underline"
          onClick={() => drill("completeness", "incomplete")}
        >
          {data.summary.incomplete} incomplete records
        </button>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Trend
          key={Object.keys(data.summary.amounts).join()}
          data={data}
          drill={drill}
        />
        <Breakdown
          label="Loss reasons"
          field="reason"
          items={data.groups.reason}
          drill={drill}
        />
        <Breakdown
          label="Stage before loss"
          field="stage"
          items={data.groups.stage}
          drill={drill}
        />
        <Breakdown
          label="Competitors selected"
          field="competitor"
          items={data.groups.competitor}
          drill={drill}
        />
      </div>
    </>
  );
}
export function Performance({
  data,
  drill,
  rep,
}: {
  data: Dashboard;
  drill: Drill;
  rep: boolean;
}) {
  return (
    <>
      {(rep ? ["source"] : ["team", "owner", "source"]).map((key) => (
        <Card key={key} className="min-w-0">
          <h2 className="mb-4 font-semibold">
            {{ team: "Team", owner: "Sales rep", source: "Lead source" }[key]}{" "}
            performance
          </h2>
          <div className="overflow-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  {[
                    "Name",
                    ...(key === "owner" ? ["Team"] : []),
                    "Matched",
                    "Lost",
                    "Won",
                    "Closed",
                    "Overall loss rate",
                    "Lost value",
                    "Top reason",
                    "Avg. days",
                  ].map((h) => (
                    <th className="p-3" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.groups[key]?.map((r) => (
                  <tr key={r.key} className="border-b border-slate-100">
                    <td className="p-3">
                      <button
                        className="text-blue-700"
                        onClick={() => drill(key, r.key)}
                      >
                        {r.name}
                      </button>
                    </td>
                    {[
                      ...(key === "owner" ? [r.teams?.join(", ") ?? "—"] : []),
                      r.count,
                      r.lost,
                      r.won,
                      r.won + r.lost,
                      r.rate === null ? "—" : r.rate + "%",
                      amounts(r.amounts),
                      r.top.join(", ") || "—",
                      r.days ?? "—",
                    ].map((v, i) => (
                      <td key={i} className="p-3">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </>
  );
}
