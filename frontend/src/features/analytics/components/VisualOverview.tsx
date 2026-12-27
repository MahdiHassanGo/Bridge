"use client";

import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { AnalyticsDashboardResponse, AnalyticsPeriod, DailyTrendPoint } from "@/types/analytics";

const COLORS = ["#ee4a89", "#8b5bd8", "#ffb42e", "#42b9d8", "#6259ca", "#f38359", "#43bba5", "#8392ad", "#a78bfa"];
const grid = "#edf0f6";
const tick = { fill: "#9aa5b8", fontSize: 11 };
const tooltip = { borderRadius: 14, border: "1px solid #edf0f6", boxShadow: "0 12px 30px #18264a14", fontSize: 12 };

export function monthlyCohorts(points: DailyTrendPoint[]) {
  const months = new Map<string, { month: string; created: number; converted: number; notConverted: number }>();
  for (const point of points) {
    const month = point.day.slice(0, 7);
    const item = months.get(month) ?? { month, created: 0, converted: 0, notConverted: 0 };
    item.created += point.leads_created;
    item.converted += point.leads_converted;
    item.notConverted += point.leads_created - point.leads_converted;
    months.set(month, item);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

function dailyHeatmap(points: DailyTrendPoint[]) {
  const counts = new Map(points.map((point) => [point.day, point.leads_created]));
  const days = [...counts.keys()].sort();
  if (!days.length) return [];
  const last = new Date(`${days[days.length - 1]}T00:00:00Z`);
  const first = new Date(`${days[0]}T00:00:00Z`);
  const start = new Date(Math.max(first.getTime(), last.getTime() - 83 * 86400000));
  const result: { day: string; count: number }[] = [];
  for (let time = start.getTime(); time <= last.getTime(); time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    result.push({ day, count: counts.get(day) ?? 0 });
  }
  return result;
}

export function VisualOverview({ data, period, onSelectSource }: { data: AnalyticsDashboardResponse; period: AnalyticsPeriod; onSelectSource: (id: string) => void }) {
  const [ranking, setRanking] = useState<"team" | "rep">("team");
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const months = monthlyCohorts(data.trend);
  const heatmap = dailyHeatmap(data.trend);
  const heatmapMax = Math.max(1, ...heatmap.map((day) => day.count));
  const selectedIndex = Math.max(0, months.findIndex((item) => item.month === selectedMonth));
  const activeIndex = months.some((item) => item.month === selectedMonth) ? selectedIndex : months.length - 1;
  const activeMonth = months[activeIndex];
  const previousMonth = months[activeIndex - 1];
  const conversion = activeMonth?.created ? Math.round(activeMonth.converted / activeMonth.created * 100) : 0;
  const difference = previousMonth ? activeMonth.created - previousMonth.created : null;
  const sources = data.by_source.filter((s) => s.total_leads > 0);
  const knownSources = sources.filter((s) => s.source_id !== null);
  const sourceQueries = useQueries({ queries: knownSources.map((source) => ({
    queryKey: ["analytics", "source-trend", period, source.source_id],
    queryFn: () => apiFetch<AnalyticsDashboardResponse>(`/api/v1/analytics/dashboard?${new URLSearchParams({ period, source_id: String(source.source_id) })}`),
    staleTime: 60_000,
  })) });
  const sourceLoading = sourceQueries.some((q) => q.isLoading);
  const sourceError = sourceQueries.some((q) => q.isError);
  const sourceMonths = new Map<string, Record<string, string | number>>();
  for (const month of months) sourceMonths.set(month.month, { month: month.month });
  knownSources.forEach((source, index) => {
    for (const month of monthlyCohorts(sourceQueries[index]?.data?.trend ?? [])) {
      const row = sourceMonths.get(month.month) ?? { month: month.month };
      row[`source_${source.source_id}`] = month.created;
      sourceMonths.set(month.month, row);
    }
  });
  if (sources.some((source) => source.source_id === null) && !sourceLoading && !sourceError) {
    for (const month of months) {
      const row = sourceMonths.get(month.month)!;
      row.source_unspecified = Math.max(0, month.created - knownSources.reduce((sum, source) => sum + Number(row[`source_${source.source_id}`] ?? 0), 0));
    }
  }
  const topSources = [...sources].sort((a, b) => b.total_leads - a.total_leads).slice(0, 3);
  const restSources = sources.filter((source) => !topSources.includes(source));
  const chartSources = [
    ...topSources.map((source) => ({ key: source.source_id === null ? "source_unspecified" : `source_${source.source_id}`, label: source.source_label, color: COLORS[sources.indexOf(source) % COLORS.length] })),
    ...(restSources.length ? [{ key: "remaining_sources", label: "Other sources", color: "#a9b3c8" }] : []),
  ];
  for (const row of sourceMonths.values()) {
    row.remaining_sources = restSources.reduce((sum, source) => sum + Number(row[source.source_id === null ? "source_unspecified" : `source_${source.source_id}`] ?? 0), 0);
  }
  const sourceTrend = [...sourceMonths.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)));
  const leading = [...sources].sort((a,b) => b.total_leads-a.total_leads)[0];
  const comparison = sources.map(s => ({name: s.source_label, converted: s.converted_leads, remaining: -(s.total_leads - s.converted_leads)}));
  const leaderboard = ranking === "team" ? data.by_team.map(r => ({id:r.team_id ?? "unassigned", name:r.team_name, leads:r.total_leads, rate:r.conversion_rate})) : data.by_rep.map(r => ({id:r.user_id, name:r.full_name, leads:r.total_leads, rate:r.conversion_rate}));
  const ranked = [...leaderboard].sort((a,b) => b.leads-a.leads).slice(0,5);
  const panel = "rounded-2xl border border-[#edf0f6] shadow-[0_12px_35px_rgba(44,55,90,0.05)]";
  return <div className="space-y-5">
    <div className="grid gap-5 xl:grid-cols-3">
      <Card className={`${panel} xl:col-span-2`}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-500">Your growth</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Monthly leads by source</h2><p className="mt-1 text-xs text-slate-500">Lead creation month - source breakdown</p></div><span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700">Monthly</span></div>
        {sourceLoading ? <p className="flex h-72 items-center justify-center text-sm text-slate-500">Loading source breakdown...</p> : sourceError ? <p role="alert" className="flex h-72 items-center justify-center text-sm text-red-700">Could not load the monthly source breakdown.</p> : sourceTrend.length ? <><div className="h-72 min-w-0" aria-label="Monthly lead counts by source"><ResponsiveContainer width="100%" height="100%"><BarChart data={sourceTrend} margin={{top:10,right:8,left:-22,bottom:0}} barSize={32}><CartesianGrid stroke={grid} vertical={false}/><XAxis dataKey="month" tickLine={false} axisLine={false} tick={tick}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick}/><Tooltip contentStyle={tooltip} cursor={{fill:"#f8f9fd"}}/><Legend iconType="circle"/>{chartSources.map((source)=><Bar key={source.key} name={source.label} dataKey={(row: Record<string, string | number>) => Number(row[source.key] ?? 0)} stackId="source" fill={source.color}/>)}</BarChart></ResponsiveContainer></div><details className="mt-3 text-xs text-slate-600"><summary className="cursor-pointer font-medium text-violet-700">View monthly figures</summary><div className="overflow-x-auto"><table className="mt-2 w-full text-left"><thead><tr><th>Creation month</th>{chartSources.map(source=><th key={source.key}>{source.label}</th>)}</tr></thead><tbody>{sourceTrend.map(row=><tr key={String(row.month)}><td>{row.month}</td>{chartSources.map(source=><td key={source.key}>{Number(row[source.key] ?? 0)}</td>)}</tr>)}</tbody></table></div></details></> : <Empty />}
      </Card>
      <Card className={panel}><p className="text-[10px] font-bold uppercase tracking-[.2em] text-pink-500">Acquisition mix</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Lead sources</h2><p className="mt-1 text-xs text-slate-500">Share of leads in the selected period</p>
        {sources.length ? <><div className="relative mx-auto h-56 w-full max-w-64" aria-label="Lead source distribution"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={sources} dataKey="total_leads" nameKey="source_label" innerRadius="62%" outerRadius="85%" paddingAngle={2} stroke="none">{sources.map((s,i)=><Cell key={s.source_id ?? s.source_label} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip contentStyle={tooltip}/></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-3xl font-bold text-slate-900">{data.kpis.total_leads}</span><span className="text-xs text-slate-400">total leads</span></div></div><ul className="grid grid-cols-2 gap-x-3 gap-y-2.5">{sources.map((s,i)=><li key={s.source_id ?? s.source_label}><button type="button" disabled={s.source_id === null} onClick={()=>s.source_id !== null && onSelectSource(String(s.source_id))} className="flex w-full items-center gap-2 rounded text-left text-xs text-slate-600 hover:text-violet-700 disabled:cursor-default"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background:COLORS[i%COLORS.length]}}/><span className="truncate">{s.source_label}</span><span className="ml-auto whitespace-nowrap font-semibold text-slate-800">{data.kpis.total_leads ? Math.round(s.total_leads/data.kpis.total_leads*100) : 0}%</span></button></li>)}</ul></> : <Empty/>}
      </Card>
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <Card className={`${panel} overflow-hidden`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-600">Momentum</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Lead growth trend</h2><p className="mt-1 text-xs text-slate-500">Lead creation month ? current conversion status</p></div>
          {activeMonth && <label className="text-xs font-medium text-slate-500">Month <select aria-label="Select trend month" value={activeMonth.month} onChange={(e)=>setSelectedMonth(e.target.value)} className="ml-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700">{months.map(m=><option key={m.month} value={m.month}>{m.month}</option>)}</select></label>}
        </div>
        {activeMonth ? <>
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-gradient-to-r from-violet-50 via-fuchsia-50 to-cyan-50 p-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Leads created</p><p className="mt-1 text-2xl font-bold text-slate-900">{activeMonth.created}</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Converted</p><p className="mt-1 text-2xl font-bold text-violet-700">{activeMonth.converted}</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Conversion</p><p className="mt-1 text-2xl font-bold text-pink-600">{conversion}%</p></div>
            <div className="col-span-3 mt-1"><div className="h-1.5 overflow-hidden rounded-full bg-white/90"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500" style={{width:`${conversion}%`}}/></div><p className="mt-2 text-xs text-slate-500">{difference === null ? "No earlier month to compare" : `${difference > 0 ? "+" : ""}${difference} leads compared with ${previousMonth.month}`} ? conversion reflects current status</p></div>
          </div>
          <div className="mt-3 h-52" aria-label="Monthly lead growth trend"><ResponsiveContainer width="100%" height="100%"><AreaChart data={months} margin={{top:10,right:8,left:-22,bottom:0}} onClick={(event)=>{if (event?.activeLabel) setSelectedMonth(String(event.activeLabel));}}><defs><linearGradient id="analyticsLeadFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.28}/><stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.01}/></linearGradient></defs><CartesianGrid stroke={grid} vertical={false}/><XAxis dataKey="month" tickLine={false} axisLine={false} tick={tick}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick}/><Tooltip contentStyle={tooltip}/><Legend iconType="circle"/><ReferenceLine x={activeMonth.month} stroke="#bba8ee" strokeDasharray="4 4"/><Area type="monotone" dataKey="created" name="Created leads" stroke="#805ce1" strokeWidth={3} fill="url(#analyticsLeadFill)" activeDot={{r:6,stroke:"white",strokeWidth:3}}/><Area type="monotone" dataKey="converted" name="Currently converted" stroke="#f25b91" strokeWidth={2.5} fill="none" activeDot={{r:5,stroke:"white",strokeWidth:2}}/></AreaChart></ResponsiveContainer></div>
          <p className="mt-1 text-center text-[11px] text-slate-400">Click the chart or choose a month to explore</p>
        </> : <Empty/>}
      </Card>
      <Card className={panel}><p className="text-[10px] font-bold uppercase tracking-[.2em] text-pink-500">Source comparison</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Conversion by source</h2><p className="mt-1 text-xs text-slate-500">Converted vs not converted · bar direction is a visual comparison</p>{comparison.length ? <><div className="mt-4 h-64" aria-label="Converted and not converted leads by source"><ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={comparison} margin={{left:10,right:10,top:0,bottom:0}}><CartesianGrid stroke={grid} horizontal={false}/><XAxis type="number" tickLine={false} axisLine={false} tick={tick} tickFormatter={(v:number)=>String(Math.abs(v))}/><YAxis type="category" dataKey="name" width={85} tickLine={false} axisLine={false} tick={tick}/><ReferenceLine x={0} stroke="#cbd5e1"/><Tooltip contentStyle={tooltip} formatter={(value)=>Math.abs(Number(value))}/><Legend iconType="circle"/><Bar name="Not converted" dataKey="remaining" fill="#f18eae" radius={[5,0,0,5]} maxBarSize={12}/><Bar name="Converted" dataKey="converted" fill="#785cdb" radius={[0,5,5,0]} maxBarSize={12}/></BarChart></ResponsiveContainer></div><p className="text-xs text-slate-400">Both sides represent lead counts, not negative results.</p></> : <Empty/>}</Card>
    </div>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-slate-900 shadow-[0_12px_35px_rgba(44,55,90,0.05)]">
        <p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-500">Where leads come from</p><h2 className="mt-2 text-lg font-semibold">Top lead sources</h2><p className="mt-1 text-xs text-slate-500">Share of leads in the selected period</p>
        <div className="mt-6 space-y-4">{[...sources].sort((a,b)=>b.total_leads-a.total_leads).slice(0,5).map((source,index)=>{const share=data.kpis.total_leads ? Math.round(source.total_leads/data.kpis.total_leads*100) : 0; return <div key={source.source_id ?? "unspecified"} className="grid grid-cols-[90px_1fr_46px] items-center gap-3 text-xs"><span className="truncate text-slate-600">{source.source_label}</span><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{width:`${share}%`,background:["linear-gradient(90deg,#24c6dc,#7464ed)","linear-gradient(90deg,#ef6ab3,#9260ef)","linear-gradient(90deg,#ffbd32,#fc7680)","linear-gradient(90deg,#24c6dc,#5488ee)","linear-gradient(90deg,#d77ce7,#ef82bd)"][index]}}/></div><span className="text-right font-semibold">{share}%</span></div>})}{!sources.length && <p className="text-sm text-slate-500">No sources in this period.</p>}</div>
      </section>
      <section className="rounded-2xl border border-[#edf0f6] bg-white p-5 text-slate-900 shadow-[0_12px_35px_rgba(44,55,90,0.05)]">
        <div className="flex flex-wrap items-start gap-4 xl:flex-nowrap"><div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-600">Daily activity</p><h2 className="mt-2 text-lg font-semibold">Lead activity heatmap</h2><p className="mt-1 text-xs text-slate-500">Leads created per day - up to the latest 12 weeks with activity</p>
        {heatmap.length ? <><div className="mt-4 grid w-fit max-w-full grid-flow-col grid-rows-7 gap-[3px] overflow-x-auto pb-1" aria-label="Daily lead creation heatmap">{heatmap.map(({day,count})=><div key={day} title={`${day}: ${count} lead${count === 1 ? "" : "s"}`} aria-label={`${day}: ${count} leads`} className="h-3 w-3 rounded-[3px]" style={{backgroundColor:count ? `rgba(139, 92, 246, ${0.20 + 0.80 * count / heatmapMax})` : "#f1f5f9"}}/>)}</div><div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-slate-500"><span>{heatmap[0].day} - {heatmap[heatmap.length-1].day}</span><span className="flex items-center gap-1">Less <i className="h-2.5 w-2.5 rounded-sm bg-slate-100"/><i className="h-2.5 w-2.5 rounded-sm bg-violet-500/25"/><i className="h-2.5 w-2.5 rounded-sm bg-violet-500/60"/><i className="h-2.5 w-2.5 rounded-sm bg-violet-500"/> More</span></div></> : <p className="mt-6 text-sm text-slate-500">No lead activity in this period.</p>}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 xl:w-[180px] xl:shrink-0" aria-label="Lead highlights">
            <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-3"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold text-violet-600">&#8599;</span><p className="mt-2 text-[10px] font-medium leading-4 text-slate-500">Lead<br/>conversion</p><p className="mt-1 text-lg font-semibold text-slate-900">{data.kpis.conversion_rate}%</p><p className="mt-1 text-[10px] text-slate-500">{data.kpis.converted_leads} converted</p></div>
            <div className="rounded-xl border border-pink-100 bg-pink-50/60 p-3"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold text-pink-500">&#10022;</span><p className="mt-2 text-[10px] font-medium leading-4 text-slate-500">Hot lead<br/>share</p><p className="mt-1 text-lg font-semibold text-slate-900">{data.kpis.total_leads ? Math.round(data.kpis.hot_leads / data.kpis.total_leads * 1000) / 10 : 0}%</p><p className="mt-1 text-[10px] text-slate-500">{data.kpis.hot_leads} hot leads</p></div>
          </div>
        </div>
      </section>
    </div>
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className={`${panel} bg-gradient-to-br from-[#7255cf] to-[#aa65d4] text-white`}><div className="flex items-center gap-2"><Sparkles className="h-4 w-4"/><h2 className="font-semibold">Source spotlight</h2></div><p className="mt-2 text-xs text-white/75">Your largest acquisition channel</p>{leading ? <><p className="mt-6 text-2xl font-semibold">{leading.source_label}</p><p className="mt-1 text-sm text-white/80">{leading.total_leads} leads · {leading.conversion_rate}% conversion</p><div className="mt-6 rounded-xl bg-white/15 p-3 text-xs leading-5">{data.kpis.total_leads ? Math.round(leading.total_leads/data.kpis.total_leads*100) : 0}% of leads in this view came from this source.</div></> : <p className="mt-6 text-sm text-white/80">No source data for this period.</p>}</Card>
      <Card className={`${panel} lg:col-span-2`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-semibold text-slate-900">Leaderboard</h2><p className="text-xs text-slate-500">Ranked by leads</p></div><div className="flex rounded-lg bg-slate-100 p-1">{(["team","rep"] as const).map(v=><button key={v} type="button" aria-pressed={ranking===v} onClick={()=>setRanking(v)} className={`rounded-md px-3 py-1 text-xs font-medium ${ranking===v ? "bg-white text-violet-700 shadow-sm" : "text-slate-500"}`}>{v === "team" ? "Team" : "Rep"}</button>)}</div></div><ol className="mt-4 grid gap-3 sm:grid-cols-2">{ranked.map((row,i)=><li key={row.id} className="flex items-center gap-3 rounded-xl bg-slate-50/80 p-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-xs font-semibold text-violet-700">{String(i+1).padStart(2,"0")}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{row.name}</p><p className="text-xs text-slate-500">{row.rate}% converted</p></div><span className="flex items-center text-sm font-semibold text-slate-900">{row.leads}<ArrowUpRight className="h-3 w-3 text-violet-500"/></span></li>)}</ol>{!ranked.length && <p className="mt-6 text-sm text-slate-500">No performance data in this period.</p>}</Card>
    </div>
  </div>;
}
function Empty() { return <p className="flex h-56 items-center justify-center text-sm text-slate-500">No data in this period</p>; }
