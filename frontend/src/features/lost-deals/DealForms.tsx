"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/api";
import type { Lead } from "@/types/leads";
import {
  date,
  input,
  money,
  useRecords,
  useReport,
  useSave,
  type Deal,
  type Page,
  type Reason,
} from "./api";

type Close = { close: () => void };
export function Modal({
  title,
  children,
  close,
  drawer = false,
}: Close & { title: string; children: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      className={
        "w-full max-w-lg bg-white p-6 text-sm text-slate-800 shadow-xl backdrop:bg-slate-950/40 " +
        (drawer
          ? "ml-auto h-dvh max-h-dvh"
          : "m-auto rounded-2xl max-h-[95dvh]")
      }
    >
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Feedback({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="text-red-700">
      {error.message}{" "}
      {error instanceof ApiError && error.status === 409 && (
        <button
          className="underline"
          type="button"
          onClick={() => location.reload()}
        >
          Refresh
        </button>
      )}
    </div>
  );
}
function Create({ lead, close }: Close & { lead: Lead }) {
  const save = useSave(close);
  return (
    <Modal title="Create deal" close={close}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          save.mutate({
            path: "deals",
            body: {
              ...fields,
              lead_id: lead.id,
              lead_version: lead.version,
              amount: fields.amount || null,
              expected_close_date: fields.expected_close_date || null,
            },
          });
        }}
      >
        <p>
          {lead.contact.full_name} · {lead.owner?.full_name ?? "Unassigned"} ·{" "}
          {lead.status === "new"
            ? "New Lead"
            : lead.status === "contacted"
              ? "Contacted"
              : "Qualified"}
        </p>
        <label className="block">
          Deal title
          <input
            className={input}
            name="title"
            maxLength={200}
            required
            defaultValue={lead.title}
          />
        </label>
        <p className="text-xs text-slate-500">
          Budget range {money(lead.budget_min, lead.currency)} –{" "}
          {money(lead.budget_max, lead.currency)}
        </p>
        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-2">
            Amount
            <input
              className={input}
              type="number"
              min="0"
              step=".01"
              name="amount"
            />
          </label>
          <label>
            Currency
            <input
              className={input}
              name="currency"
              required
              pattern="[A-Z]{3}"
              defaultValue={lead.currency}
            />
          </label>
        </div>
        <label className="block">
          Expected close date
          <input className={input} type="date" name="expected_close_date" />
        </label>
        <Feedback error={save.error} />
        <Button isLoading={save.isPending}>Create deal</Button>
      </form>
    </Modal>
  );
}
export function LossForm({ deal, close }: Close & { deal: Deal }) {
  const reasons = useReport<Reason[]>("lost-deals/reasons");
  const save = useSave(close);
  const edit = deal.status === "lost";
  const [version] = useState(deal.version);
  const [reason, setReason] = useState(String(deal.lost_reason_id ?? ""));
  const [note, setNote] = useState(deal.lost_note ?? "");
  return (
    <Modal title={edit ? "Edit loss" : "Mark deal as lost"} close={close}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          save.mutate({
            path: "deals/" + deal.id + (edit ? "/loss" : "/mark-lost"),
            method: edit ? "PATCH" : "POST",
            body: {
              version,
              lost_reason_id: Number(reason),
              lost_competitor: fields.get("competitor") || null,
              lost_note: note || null,
            },
          });
        }}
      >
        <div className="rounded-lg bg-slate-50 p-3">
          <strong>{deal.title}</strong>
          <p>
            {deal.customer} · {money(deal.amount, deal.currency)}
          </p>
          <p>{edit ? date(deal.closed_at) : deal.stage + " → Lost"}</p>
        </div>
        <label className="block">
          Loss reason *
          <select
            className={input}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            <option value="">Select a reason</option>
            {reasons.data
              ?.filter((r) => r.is_active || r.id === deal.lost_reason_id)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
          </select>
        </label>
        <Feedback error={reasons.error} />
        <label className="block">
          Competitor
          <input
            className={input}
            name="competitor"
            maxLength={120}
            defaultValue={deal.lost_competitor ?? ""}
          />
        </label>
        {reasons.data?.find((r) => r.id === Number(reason))?.code ===
          "competitor" && <p>Leave blank if the buyer withheld the name.</p>}
        <label className="block">
          Notes
          <textarea
            className={input}
            rows={4}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <span className="text-xs">{note.length} / 2000</span>
        </label>
        <Feedback error={save.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            isLoading={save.isPending}
            disabled={!reason}
            variant={edit ? "primary" : "danger"}
          >
            {edit ? "Save changes" : "Confirm loss"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function LeadDeal({ lead }: { lead: Lead }) {
  const query = useReport<Page>("deals?lead_id=" + lead.id);
  const deal = query.data?.items[0];
  const [action, setAction] = useState("");
  const close = () => setAction("");
  return (
    <Card>
      <h2 className="mb-3 font-semibold">Sales deal</h2>
      <Feedback error={query.error} />
      {query.isPending ? (
        "Loading…"
      ) : deal ? (
        <div className="space-y-2 text-sm">
          <p>
            {deal.title} · {money(deal.amount, deal.currency)}
          </p>
          <p>
            {deal.stage} · {deal.reason ?? date(deal.expected_close_date)}
          </p>
          <Button variant="secondary" onClick={() => setAction("detail")}>
            View deal
          </Button>
          {deal.status !== "won" && (
            <Button variant="ghost" onClick={() => setAction("loss")}>
              {deal.status === "lost" ? "Edit loss" : "Mark as lost"}
            </Button>
          )}
        </div>
      ) : (
        query.isSuccess &&
        lead.status !== "unqualified" && (
          <Button onClick={() => setAction("create")}>Create deal</Button>
        )
      )}
      {action === "create" && <Create lead={lead} close={close} />}
      {action === "loss" && deal && <LossForm deal={deal} close={close} />}
      {action === "detail" && deal && <Details id={deal.id} close={close} />}
    </Card>
  );
}
export function Details({ id, close }: Close & { id: string }) {
  const query = useReport<Deal>("deals/" + id);
  const d = query.data;
  const [edit, setEdit] = useState(false);
  return (
    <Modal title="Deal details" drawer close={close}>
      <Feedback error={query.error} />
      {query.isPending && "Loading…"}
      {d && (
        <div className="space-y-5 break-words">
          <div>
            <h3 className="text-xl font-semibold">{d.title}</h3>
            <p>
              {d.customer} · {money(d.amount, d.currency)}
            </p>
          </div>
          <dl className="space-y-2">
            {Object.entries({
              Company: d.company,
              Owner: d.owner ?? "Unassigned",
              Team: d.team,
              Source: d.source,
              Stage: d.stage,
              "Expected close": date(d.expected_close_date),
              "Previous stage": d.previous_stage,
              Closed: date(d.closed_at),
              Reason: d.reason,
              Competitor: d.lost_competitor,
              "Days to close": d.closed_at
                ? (
                    (Date.parse(d.closed_at) - Date.parse(d.created_at)) /
                    86400000
                  ).toFixed(1)
                : null,
            }).map(([key, v]) => (
              <div
                key={key}
                className="flex justify-between gap-4 border-b border-slate-100 pb-2"
              >
                <dt className="text-slate-500">{key}</dt>
                <dd>{v ?? "Not recorded"}</dd>
              </div>
            ))}
          </dl>
          <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4">
            {d.lost_note || "No notes recorded"}
          </p>
          <h3 className="font-semibold">Stage history</h3>
          <ol className="space-y-3 border-l-2 border-blue-200 pl-4">
            {d.history?.map((h) => (
              <li key={h.changed_at}>
                {h.name} · {date(h.changed_at)}
              </li>
            ))}
          </ol>
          {d.lead_id && (
            <div className="flex gap-4 text-blue-700">
              <Link href={"/leads/" + d.lead_id}>View lead</Link>
              <Link href={"/leads/" + d.lead_id + "#communications"}>
                Communication history
              </Link>
            </div>
          )}
          {d.status !== "won" && (
            <Button onClick={() => setEdit(true)}>
              {d.status === "lost" ? "Edit loss" : "Mark as lost"}
            </Button>
          )}
          {edit && <LossForm deal={d} close={() => setEdit(false)} />}
        </div>
      )}
    </Modal>
  );
}
export function Picker({ close }: Close) {
  const [q, setQ] = useState("");
  const query = useRecords("deals?q=" + encodeURIComponent(q));
  const [deal, setDeal] = useState<Deal>();
  if (deal) return <LossForm deal={deal} close={close} />;
  return (
    <Modal title="Select an open deal" close={close}>
      <input
        maxLength={200}
        className={input}
        placeholder="Search open deals"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <Feedback error={query.error} />
      {query.data?.pages
        .flatMap((p) => p.items)
        .map((d) => (
          <button
            key={d.id}
            className="block w-full border-b border-slate-100 py-3 text-left hover:bg-slate-100"
            onClick={() => setDeal(d)}
          >
            {d.title}
            <span className="block text-slate-500">
              {d.customer} · {money(d.amount, d.currency)}
            </span>
          </button>
        ))}
      {query.data && !query.data.pages[0].items.length && (
        <Link href="/leads">No open deals found. View leads</Link>
      )}
      {query.hasNextPage && (
        <Button onClick={() => query.fetchNextPage()}>Load more</Button>
      )}
    </Modal>
  );
}
export function ManageReasons({ close }: Close) {
  const query = useReport<Reason[]>("lost-deals/reasons");
  const save = useSave();
  return (
    <Modal title="Manage reasons" close={close}>
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          save.mutate(
            {
              path: "lost-deals/reasons",
              body: Object.fromEntries(new FormData(form)),
            },
            { onSuccess: () => form.reset() },
          );
        }}
      >
        <input
          className={input}
          required
          name="code"
          placeholder="short_code"
          maxLength={40}
          pattern="[a-z][a-z0-9_]*"
        />
        <input
          className={input}
          name="label"
          required
          placeholder="Label"
          maxLength={80}
        />
        <Button isLoading={save.isPending}>Add</Button>
      </form>
      <Feedback error={save.error || query.error} />
      {query.data?.map((r) => (
        <form
          className="my-2 flex items-center gap-2"
          key={r.id}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            save.mutate({
              path: "lost-deals/reasons/" + r.id,
              method: "PATCH",
              body: { label: data.get("label"), is_active: data.has("active") },
            });
          }}
        >
          <input
            className={input}
            defaultValue={r.label}
            name="label"
            required
            maxLength={80}
          />
          <label>
            <input type="checkbox" name="active" defaultChecked={r.is_active} />{" "}
            Active
          </label>
          <Button variant="secondary" isLoading={save.isPending}>
            Save
          </Button>
        </form>
      ))}
    </Modal>
  );
}
