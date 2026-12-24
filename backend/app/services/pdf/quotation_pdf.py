"""Zero-dependency quotation PDF renderer.

Builds a clean, professional single/multi-page A4 PDF using only the Python
standard library so no extra PDF package is required.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from textwrap import wrap

PAGE_WIDTH = 595
PAGE_HEIGHT = 842
MARGIN = 48
CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN


@dataclass(frozen=True)
class QuotationPdfItem:
    position: int
    name: str
    description: str | None
    quantity: Decimal
    unit: str
    unit_price: Decimal
    discount_pct: Decimal
    tax_rate: Decimal
    line_total: Decimal


@dataclass(frozen=True)
class QuotationPdfData:
    quote_number: str
    revision: int
    status: str
    currency: str
    issue_date: date
    valid_until: date | None
    deal_title: str
    contact_name: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None
    company_name: str | None = None
    company_address: str | None = None
    company_city: str | None = None
    lead_title: str | None = None
    items: list[QuotationPdfItem] = field(default_factory=list)
    subtotal: Decimal = Decimal("0")
    discount_type: str | None = None
    discount_value: Decimal = Decimal("0")
    discount_amount: Decimal = Decimal("0")
    tax_total: Decimal = Decimal("0")
    grand_total: Decimal = Decimal("0")
    terms: str | None = None
    created_by_name: str | None = None


def _pdf_text(value: str) -> str:
    # PDF built-in fonts use WinAnsi/Latin-1; replace unsupported glyphs safely.
    cleaned = value.replace("—", "-").replace("–", "-").replace("৳", "BDT ")
    return cleaned.encode("latin-1", errors="replace").decode("latin-1")


def _escape(value: str) -> str:
    return _pdf_text(value).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _money(value: Decimal, currency: str = "BDT") -> str:
    return f"{currency} {value:,.2f}"


def _qty(value: Decimal) -> str:
    if value == value.to_integral_value():
        return f"{value:,.0f}"
    return f"{value:,.3f}".rstrip("0").rstrip(".")


def _clip(text: str, max_chars: int) -> str:
    text = " ".join(text.split())
    if len(text) <= max_chars:
        return text
    return text[: max(0, max_chars - 1)] + "…"


class _Canvas:
    def __init__(self) -> None:
        self.pages: list[list[str]] = []
        self.commands: list[str] = []
        self.y = PAGE_HEIGHT - 54

    def new_page(self) -> None:
        if self.commands:
            self.pages.append(self.commands)
        self.commands = []
        self.y = PAGE_HEIGHT - 54

    def ensure(self, needed: float) -> None:
        if self.y - needed < 52:
            self.new_page()

    def text(
        self,
        value: str,
        x: float,
        y: float | None = None,
        *,
        size: float = 10,
        bold: bool = False,
        gray: float | None = None,
    ) -> None:
        target_y = self.y if y is None else y
        font = "F2" if bold else "F1"
        if gray is not None:
            self.commands.append(f"{gray:.2f} g")
        self.commands.append(
            f"BT /{font} {size:.2f} Tf 1 0 0 1 {x:.2f} {target_y:.2f} Tm ({_escape(value)}) Tj ET"
        )
        if gray is not None:
            self.commands.append("0 g")

    def right_text(
        self,
        value: str,
        right_x: float,
        y: float | None = None,
        *,
        size: float = 10,
        bold: bool = False,
        gray: float | None = None,
    ) -> None:
        # Approximate Helvetica character width; sufficient for clean alignment.
        width = len(_pdf_text(value)) * size * 0.5
        self.text(value, right_x - width, y, size=size, bold=bold, gray=gray)

    def line(self, x1: float, y1: float, x2: float, y2: float, *, gray: float = 0.75) -> None:
        self.commands.append(f"{gray:.2f} G 0.6 w {x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")

    def rect_fill(self, x: float, y: float, w: float, h: float, *, gray: float = 0.94) -> None:
        self.commands.append(f"{gray:.2f} g {x:.2f} {y:.2f} {w:.2f} {h:.2f} re f 0 g")

    def paragraph(
        self,
        value: str,
        x: float = MARGIN,
        *,
        size: float = 9,
        width: int = 95,
        line_height: float = 12,
        bold: bool = False,
        gray: float | None = None,
    ) -> None:
        for line in wrap(_pdf_text(value), width=width) or [""]:
            self.ensure(line_height)
            self.text(line, x, size=size, bold=bold, gray=gray)
            self.y -= line_height


def _build_content_streams(data: QuotationPdfData) -> list[bytes]:
    c = _Canvas()
    currency = data.currency or "BDT"

    # Header
    c.text("BRIDGE CRM", MARGIN, size=18, bold=True)
    c.right_text("QUOTATION", PAGE_WIDTH - MARGIN, size=16, bold=True)
    c.y -= 10
    c.line(MARGIN, c.y, PAGE_WIDTH - MARGIN, c.y)
    c.y -= 18

    c.text(f"Quotation No: {data.quote_number} (Rev {data.revision})", MARGIN, size=9, bold=True)
    c.text(f"Status: {data.status.upper()}", MARGIN, y=c.y - 13, size=9)
    c.y -= 26
    c.text(f"Issue Date: {data.issue_date.strftime('%d %b %Y')}", MARGIN, size=9)
    validity = data.valid_until.strftime("%d %b %Y") if data.valid_until else "Not set"
    c.right_text(f"Valid Until: {validity}", PAGE_WIDTH - MARGIN, y=c.y, size=9)
    c.y -= 18

    # Client block
    c.ensure(78)
    c.rect_fill(MARGIN, c.y - 58, CONTENT_WIDTH, 66, gray=0.96)
    c.text("PREPARED FOR", MARGIN + 10, y=c.y - 4, size=8, bold=True, gray=0.4)
    c.text(
        data.company_name or data.contact_name or "Customer",
        MARGIN + 10,
        y=c.y - 18,
        size=11,
        bold=True,
    )
    details: list[str] = []
    if data.contact_name and data.contact_name != (data.company_name or ""):
        details.append(data.contact_name)
    if data.contact_phone:
        details.append(data.contact_phone)
    if data.contact_email:
        details.append(data.contact_email)
    if data.company_address:
        details.append(data.company_address)
    if data.company_city:
        details.append(data.company_city)
    detail_text = " | ".join(details) if details else "Customer details not provided"
    c.text(_clip(detail_text, 105), MARGIN + 10, y=c.y - 30, size=8, gray=0.25)

    right_x = MARGIN + CONTENT_WIDTH - 10
    c.text(_clip(f"Deal: {data.deal_title}", 45), 310, y=c.y - 4, size=8, bold=True, gray=0.4)
    if data.lead_title:
        c.text(_clip(f"Lead: {data.lead_title}", 50), 310, y=c.y - 16, size=8, gray=0.25)
    if data.created_by_name:
        c.text(
            _clip(f"Prepared by: {data.created_by_name}", 50), 310, y=c.y - 28, size=8, gray=0.25
        )
    c.text(f"Currency: {currency}", right_x, y=c.y - 40, size=8, gray=0.25)
    c.y -= 74

    # Item table header
    col_x = {
        "name": MARGIN + 4,
        "qty": 268,
        "unit": 306,
        "price": 372,
        "discount": 440,
        "tax": 474,
        "total": PAGE_WIDTH - MARGIN - 4,
    }
    c.ensure(60)
    c.rect_fill(MARGIN, c.y - 6, CONTENT_WIDTH, 18, gray=0.88)
    c.text("#", col_x["name"] - 2, y=c.y + 1, size=7.5, bold=True)
    c.text("Item / Description", col_x["name"] + 14, y=c.y + 1, size=7.5, bold=True)
    c.text("Qty", col_x["qty"], y=c.y + 1, size=7.5, bold=True)
    c.text("Unit", col_x["unit"], y=c.y + 1, size=7.5, bold=True)
    c.right_text("Unit Price", col_x["price"] + 46, y=c.y + 1, size=7.5, bold=True)
    c.right_text("Disc %", col_x["discount"] + 26, y=c.y + 1, size=7.5, bold=True)
    c.right_text("Tax %", col_x["tax"] + 22, y=c.y + 1, size=7.5, bold=True)
    c.right_text("Line Total", col_x["total"], y=c.y + 1, size=7.5, bold=True)
    c.y -= 16

    for index, item in enumerate(data.items):
        desc_lines = wrap(item.description, width=48) if item.description else []
        row_height = 16 + max(0, len(desc_lines)) * 9
        c.ensure(row_height + 8)
        if index % 2 == 1:
            c.rect_fill(MARGIN, c.y - row_height + 5, CONTENT_WIDTH, row_height, gray=0.975)
        c.text(str(item.position), col_x["name"] - 2, size=7.5)
        c.text(_clip(item.name, 34), col_x["name"] + 14, size=8, bold=True)
        for line_index, line in enumerate(desc_lines):
            c.text(
                _clip(line, 52), col_x["name"] + 14, y=c.y - 9 - line_index * 9, size=7, gray=0.35
            )
        c.text(_qty(item.quantity), col_x["qty"], size=8)
        c.text(_clip(item.unit, 9), col_x["unit"], size=8)
        c.right_text(f"{item.unit_price:,.2f}", col_x["price"] + 46, size=8)
        c.right_text(f"{item.discount_pct:g}", col_x["discount"] + 26, size=8)
        c.right_text(f"{item.tax_rate:g}", col_x["tax"] + 22, size=8)
        c.right_text(f"{item.line_total:,.2f}", col_x["total"], size=8, bold=True)
        c.y -= row_height + 2
        c.line(MARGIN, c.y, PAGE_WIDTH - MARGIN, c.y, gray=0.88)
        c.y -= 4

    c.y -= 8

    # Totals block
    c.ensure(88)
    label_x = 370
    value_right = PAGE_WIDTH - MARGIN - 4
    c.right_text("Subtotal", label_x, y=c.y, size=9)
    c.right_text(_money(data.subtotal, currency), value_right, y=c.y, size=9)
    c.y -= 15
    if data.discount_amount > 0:
        if data.discount_type == "percent":
            discount_label = f"Discount ({data.discount_value:g}%)"
        else:
            discount_label = "Discount"
        c.right_text(discount_label, label_x, y=c.y, size=9)
        c.right_text(f"- {_money(data.discount_amount, currency)}", value_right, y=c.y, size=9)
        c.y -= 15
    c.right_text("Tax / VAT", label_x, y=c.y, size=9)
    c.right_text(_money(data.tax_total, currency), value_right, y=c.y, size=9)
    c.y -= 6
    c.line(label_x - 120, c.y, PAGE_WIDTH - MARGIN, c.y, gray=0.45)
    c.y -= 18
    c.right_text("GRAND TOTAL", label_x, y=c.y, size=11, bold=True)
    c.right_text(_money(data.grand_total, currency), value_right, y=c.y, size=11, bold=True)
    c.y -= 30

    # Terms
    c.ensure(60)
    c.text("TERMS & NOTES", MARGIN, size=9, bold=True)
    c.y -= 15
    if data.terms:
        c.paragraph(data.terms, MARGIN, size=8.5, width=100, line_height=11, gray=0.2)
    else:
        c.text("No additional terms provided.", MARGIN, size=8.5, gray=0.45)
        c.y -= 13

    if data.valid_until:
        c.ensure(24)
        c.y -= 6
        c.text(
            f"This quotation is valid until {data.valid_until.strftime('%d %b %Y')}.",
            MARGIN,
            size=8,
            gray=0.35,
        )

    if not c.commands:
        c.text("Quotation", MARGIN, size=10)
    c.new_page()

    total_pages = len(c.pages)
    for page_index, commands in enumerate(c.pages, start=1):
        commands.append("0.45 g")
        footer = f"Bridge CRM - {_escape(data.quote_number)} - Page {page_index} of {total_pages}"
        commands.append(f"BT /F1 7.5 Tf 1 0 0 1 {MARGIN} 28 Tm ({footer}) Tj ET")
        commands.append("0 g")

    return ["\n".join(page).encode("latin-1", errors="replace") for page in c.pages]


def render_quotation_pdf(data: QuotationPdfData) -> bytes:
    """Render a quotation to a valid PDF byte string."""
    contents = _build_content_streams(data)

    objects: list[bytes] = [b"", b""]  # 1 = catalog, 2 = pages (filled later)

    def add_object(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    font_regular_id = add_object(
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    )
    font_bold_id = add_object(
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
    )

    page_ids: list[int] = []
    for content in contents:
        content_id = add_object(
            b"<< /Length "
            + str(len(content)).encode("ascii")
            + b" >>\nstream\n"
            + content
            + b"\nendstream"
        )
        page_id = add_object(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] "
                f"/Resources << /Font << /F1 {font_regular_id} 0 R /F2 {font_bold_id} 0 R >> >> "
                f"/Contents {content_id} 0 R >>"
            ).encode("ascii")
        )
        page_ids.append(page_id)

    kids = " ".join(f"{page_id} 0 R" for page_id in page_ids)
    objects[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objects[1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")

    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: list[int] = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{index} 0 obj\n".encode("ascii"))
        output.extend(body)
        output.extend(b"\nendobj\n")

    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(output)
