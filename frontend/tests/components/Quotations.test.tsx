import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuotationsView } from "@/features/quotations/components/QuotationsView";
import {
  calculateLine,
  calculateQuotationTotals,
  formatMoney,
} from "@/features/quotations/format";
import { useAuthStore } from "@/stores/auth-store";
import type {
  Quotation,
  QuotationSummary,
} from "@/features/quotations/types";

function makeQuotation(
  id: string,
  quoteNumber: string,
  status: Quotation["status"],
  overrides: Partial<Quotation> = {},
): Quotation {
  return {
    id,
    deal_id: "deal-1",
    quote_number: quoteNumber,
    revision: 1,
    status,
    currency: "BDT",
    subtotal: "90000.00",
    discount_type: "percent",
    discount_value: "5.00",
    tax_total: "4500.00",
    grand_total: "90000.00",
    valid_until: "2027-01-08",
    terms: "50% advance, balance before handover.",
    sent_at: status === "draft" ? null : "2026-12-25T10:00:00Z",
    responded_at: status === "accepted" || status === "rejected" ? "2026-12-26T10:00:00Z" : null,
    version: 1,
    created_by: "u1",
    created_at: "2026-12-25T09:00:00Z",
    updated_at: "2026-12-25T09:00:00Z",
    items: [
      {
        id: `${id}-item-1`,
        position: 1,
        name: "Interior design",
        description: "Full apartment design package",
        quantity: "2",
        unit: "unit",
        unit_price: "50000",
        discount_pct: "10",
        tax_rate: "5",
        line_total: "94500.00",
      },
    ],
    deal: {
      id: "deal-1",
      title: "Dhanmondi flat deal",
      status: "open",
      amount: "7800000.00",
      currency: "BDT",
      lead_id: "lead-1",
      contact_id: "contact-1",
      company_id: "company-1",
      lead: { id: "lead-1", title: "Dhanmondi flat", status: "qualified" },
      contact: {
        id: "contact-1",
        full_name: "Rahim Uddin",
        primary_email: "rahim@example.com",
        primary_phone_e164: "+8801712345678",
      },
      company: {
        id: "company-1",
        name: "Uddin Traders",
        address: "House 12, Road 5",
        city: "Dhaka",
        website: null,
      },
    },
    creator: { id: "u1", full_name: "Sales Rep", email: "rep@example.com" },
    ...overrides,
  };
}

const SUMMARY: QuotationSummary = {
  total: 3,
  draft: 1,
  sent: 1,
  accepted: 1,
  rejected: 0,
  accepted_value: "90000.00",
  total_value: "270000.00",
  currency: "BDT",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Call = { url: string; init?: RequestInit };

function installApiMock(calls: Call[]) {
  const state: Record<string, Quotation> = {
    "q-draft": makeQuotation("q-draft", "QT-2026-0001", "draft"),
    "q-sent": makeQuotation("q-sent", "QT-2026-0002", "sent"),
    "q-accepted": makeQuotation("q-accepted", "QT-2026-0003", "accepted"),
  };
  const listAll = () => Object.values(state);

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, init });

    if (url.includes("/api/v1/quotations/summary")) return json(SUMMARY);
    if (url.endsWith("/api/v1/deals")) {
      return json({
        items: [
          { id: "deal-1", title: "Dhanmondi flat deal", customer: "Rahim Uddin" },
        ],
      });
    }
    if (url.includes("/api/v1/quotations?status=accepted")) {
      return json({ items: [state["q-accepted"]], total: 1 });
    }
    if (url.includes("/api/v1/quotations?status=")) {
      const status = url.split("status=")[1] ?? "";
      const items = listAll().filter((q) => q.status === status);
      return json({ items, total: items.length });
    }
    if (url.endsWith("/api/v1/quotations") && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const created = makeQuotation("q-created", "QT-2026-0004", "draft", {
        deal_id: body.deal_id,
        subtotal: "2300.00",
        discount_value: "10.00",
        tax_total: "90.00",
        grand_total: "2160.00",
        version: 1,
      });
      state[created.id] = created;
      return json(created, 201);
    }
    if (url.endsWith("/api/v1/quotations") && method === "GET") {
      return json({ items: listAll(), total: listAll().length });
    }
    // Status transitions
    const statusMatch = url.match(/\/api\/v1\/quotations\/([^/]+)\/status$/);
    if (statusMatch && method === "POST") {
      const id = statusMatch[1];
      const body = JSON.parse(String(init?.body ?? "{}"));
      const current = state[id];
      const updated: Quotation = {
        ...current,
        status: body.status,
        sent_at: "2026-12-25T10:00:00Z",
        responded_at:
          body.status === "accepted" || body.status === "rejected"
            ? "2026-12-26T10:00:00Z"
            : null,
        version: current.version + 1,
      };
      state[id] = updated;
      return json(updated);
    }
    // PDF
    const pdfMatch = url.match(/\/api\/v1\/quotations\/([^/]+)\/pdf$/);
    if (pdfMatch) {
      return new Response(new Uint8Array([37, 80, 68, 70, 45]), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="QT-2026-0001.pdf"',
        },
      });
    }
    // Edit draft
    const patchMatch = url.match(/\/api\/v1\/quotations\/([^/]+)$/);
    if (patchMatch && method === "PATCH") {
      const id = patchMatch[1];
      const body = JSON.parse(String(init?.body ?? "{}"));
      const updated: Quotation = {
        ...state[id],
        terms: body.terms ?? state[id].terms,
        version: state[id].version + 1,
      };
      state[id] = updated;
      return json(updated);
    }
    // Detail
    const detailMatch = url.match(/\/api\/v1\/quotations\/([^/]+)$/);
    if (detailMatch && method === "GET") {
      return json(state[detailMatch[1]]);
    }
    return json({ detail: `Unexpected call: ${url}` }, 500);
  });
  return state;
}

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function parseBody(call: Call | undefined): Record<string, unknown> {
  return JSON.parse(String(call?.init?.body ?? "{}")) as Record<string, unknown>;
}

beforeEach(() => {
  vi.restoreAllMocks();
  useAuthStore.setState({ token: "token-abc", user: null, hasHydrated: true });
  URL.createObjectURL = vi.fn(() => "blob:quotation-pdf");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

describe("quotation math", () => {
  it("calculates line totals with item discount and tax", () => {
    const line = calculateLine({
      quantity: "2",
      unit_price: "50000",
      discount_pct: "10",
      tax_rate: "5",
    });
    expect(line).toEqual({
      gross: 100000,
      discount: 10000,
      net: 90000,
      tax: 4500,
      lineTotal: 94500,
    });
  });

  it("calculates subtotal, overall discount, tax and grand total", () => {
    const totals = calculateQuotationTotals(
      [
        { quantity: "2", unit_price: "1000", discount_pct: "10", tax_rate: "5" },
        { quantity: "1", unit_price: "500", discount_pct: "0", tax_rate: "0" },
      ],
      "percent",
      "10",
    );
    expect(totals).toEqual({
      subtotal: 2300,
      discountAmount: 230,
      taxTotal: 90,
      grandTotal: 2160,
    });
    expect(
      calculateQuotationTotals(
        [{ quantity: "1", unit_price: "100", discount_pct: "0", tax_rate: "0" }],
        "amount",
        "25",
      ).grandTotal,
    ).toBe(75);
    expect(formatMoney(2160)).toBe("BDT 2,160.00");
  });
});

describe("QuotationsView", () => {
  it("renders summary stats, filters, list and selected quotation detail", async () => {
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<QuotationsView />);

    expect(
      await screen.findByRole("heading", { name: "Quotations & Proposals" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("quotation-stat-total")).toHaveTextContent("3"),
    );
    expect(screen.getByTestId("quotation-stat-draft")).toHaveTextContent("1");
    expect(screen.getByTestId("quotation-stat-sent")).toHaveTextContent("1");
    expect(screen.getByTestId("quotation-stat-accepted-value")).toHaveTextContent(
      "BDT 90,000.00",
    );

    expect(await screen.findByText("QT-2026-0001")).toBeInTheDocument();
    expect(screen.getByText("QT-2026-0002")).toBeInTheDocument();
    // First item auto-selected and detail rendered.
    expect(await screen.findByText("Interior design")).toBeInTheDocument();
    expect(screen.getByText("Uddin Traders")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark Sent" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit draft" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download PDF/ })).toBeInTheDocument();
  });

  it("filters the list and performs status transitions", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<QuotationsView />);
    await screen.findByText("QT-2026-0001");

    await user.click(screen.getByRole("button", { name: "Accepted" }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.url.includes("/api/v1/quotations?status=accepted")),
      ).toBe(true),
    );
    expect(await screen.findByText("QT-2026-0003")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("QT-2026-0002")).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: "All" }));
    await screen.findByText("QT-2026-0001");
    const draftRow = screen.getByTestId("quotation-row-q-draft");
    await user.click(draftRow);
    await user.click(await screen.findByRole("button", { name: "Mark Sent" }));

    await waitFor(() =>
      expect(
        calls.some((c) => c.url.endsWith("/api/v1/quotations/q-draft/status")),
      ).toBe(true),
    );
    const sentCall = calls.find((c) =>
      c.url.endsWith("/api/v1/quotations/q-draft/status"),
    );
    expect(sentCall?.init?.method).toBe("POST");
    expect(parseBody(sentCall)).toEqual({ version: 1, status: "sent" });

    await user.click(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(
        calls.filter((c) => c.url.endsWith("/api/v1/quotations/q-draft/status")).length,
      ).toBe(2),
    );
    const acceptCall = calls.filter((c) =>
      c.url.endsWith("/api/v1/quotations/q-draft/status"),
    )[1];
    expect(parseBody(acceptCall)).toEqual({ version: 2, status: "accepted" });
  });

  it(
    "builds a quotation with live totals, add/remove lines and submits it",
    async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<QuotationsView />);
    await screen.findByText("QT-2026-0001");

    await user.click(screen.getByRole("button", { name: /New quotation/ }));
    const dialog = await screen.findByRole("dialog", { name: "New quotation" });
    await screen.findByRole("option", { name: /Dhanmondi flat deal/ });
    await user.selectOptions(within(dialog).getByLabelText("Deal"), "deal-1");

    await user.type(within(dialog).getByLabelText("Item 1 name"), "Design");
    await user.clear(within(dialog).getByLabelText("Item 1 quantity"));
    await user.type(within(dialog).getByLabelText("Item 1 quantity"), "2");
    await user.clear(within(dialog).getByLabelText("Item 1 unit price"));
    await user.type(within(dialog).getByLabelText("Item 1 unit price"), "1000");
    await user.clear(within(dialog).getByLabelText("Item 1 discount percent"));
    await user.type(within(dialog).getByLabelText("Item 1 discount percent"), "10");
    await user.clear(within(dialog).getByLabelText("Item 1 tax percent"));
    await user.type(within(dialog).getByLabelText("Item 1 tax percent"), "5");

    expect(within(dialog).getByTestId("line-total-0")).toHaveTextContent("BDT 1,890.00");

    await user.click(within(dialog).getByRole("button", { name: "Add line item" }));
    await user.type(within(dialog).getByLabelText("Item 2 name"), "Support");
    await user.clear(within(dialog).getByLabelText("Item 2 unit price"));
    await user.type(within(dialog).getByLabelText("Item 2 unit price"), "500");

    await user.selectOptions(within(dialog).getByLabelText("Discount type"), "percent");
    await user.clear(within(dialog).getByLabelText("Discount value"));
    await user.type(within(dialog).getByLabelText("Discount value"), "10");
    await user.type(within(dialog).getByLabelText("Terms & notes"), "Net 15");

    expect(within(dialog).getByTestId("quotation-subtotal")).toHaveTextContent(
      "BDT 2,300.00",
    );
    expect(within(dialog).getByTestId("quotation-discount")).toHaveTextContent(
      "- BDT 230.00",
    );
    expect(within(dialog).getByTestId("quotation-tax")).toHaveTextContent("BDT 90.00");
    expect(within(dialog).getByTestId("quotation-grand-total")).toHaveTextContent(
      "BDT 2,160.00",
    );

    // Remove line 2 and re-add to verify add/remove behaviour.
    await user.click(within(dialog).getByRole("button", { name: "Remove item 2" }));
    expect(within(dialog).queryByLabelText("Item 2 name")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add line item" }));
    await user.type(within(dialog).getByLabelText("Item 2 name"), "Support");
    await user.clear(within(dialog).getByLabelText("Item 2 unit price"));
    await user.type(within(dialog).getByLabelText("Item 2 unit price"), "500");

    await user.click(
      within(dialog).getByRole("button", { name: "Create quotation" }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.init?.method === "POST" &&
            c.url.endsWith("/api/v1/quotations"),
        ),
      ).toBe(true),
    );
    const post = calls.find(
      (c) => c.init?.method === "POST" && c.url.endsWith("/api/v1/quotations"),
    );
    const body = parseBody(post);
    expect(body).toMatchObject({
      deal_id: "deal-1",
      currency: "BDT",
      discount_type: "percent",
      discount_value: "10",
      valid_until: expect.any(String),
      terms: "Net 15",
    });
    expect(body.items).toEqual([
      {
        name: "Design",
        description: null,
        quantity: "2",
        unit: "unit",
        unit_price: "1000",
        discount_pct: "10",
        tax_rate: "5",
      },
      {
        name: "Support",
        description: null,
        quantity: "1",
        unit: "unit",
        unit_price: "500",
        discount_pct: "0",
        tax_rate: "0",
      },
    ]);
    },
    15000,
  );

  it("edits a draft quotation and downloads its PDF", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<QuotationsView />);
    await screen.findByText("QT-2026-0001");
    await screen.findByText("Interior design");

    await user.click(screen.getByRole("button", { name: "Edit draft" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit quotation" });
    expect(within(dialog).getByLabelText("Item 1 name")).toHaveValue("Interior design");
    await user.clear(within(dialog).getByLabelText("Terms & notes"));
    await user.type(within(dialog).getByLabelText("Terms & notes"), "Updated terms");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.init?.method === "PATCH" &&
            c.url.endsWith("/api/v1/quotations/q-draft"),
        ),
      ).toBe(true),
    );
    const patch = calls.find((c) => c.init?.method === "PATCH");
    expect(parseBody(patch)).toMatchObject({
      version: 1,
      terms: "Updated terms",
    });

    await user.click(screen.getByRole("button", { name: /Download PDF/ }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.url.endsWith("/api/v1/quotations/q-draft/pdf") &&
            new Headers(c.init?.headers).get("Authorization") === "Bearer token-abc",
        ),
      ).toBe(true),
    );
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("shows an error when the quotation list fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/quotations/summary")) return json(SUMMARY);
      if (url.endsWith("/api/v1/quotations")) {
        return json({ detail: "Quotation service unavailable" }, 500);
      }
      if (url.includes("/api/v1/quotations?")) {
        return json({ detail: "Quotation service unavailable" }, 500);
      }
      return json({ items: [] });
    });
    renderWithQuery(<QuotationsView />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Quotation service unavailable",
    );
  });
});
