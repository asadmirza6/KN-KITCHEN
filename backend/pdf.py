"""Single-sheet invoices. Reserve the footer before measuring variable content."""
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph, Table

ASSETS = Path(__file__).resolve().parents[1] / "public"
W, H = A4
MARGIN = 24
WIDTH = W - 2 * MARGIN
GREEN = "#10483E"
CREDIT = "Software developed by Asad Mirza | Email: asadmirza.am6@gmail.com | Contact: 0345-2777951"


def money(value):
    return f"Rs. {Decimal(value):,.2f}"


def layout(data, heading, creator, width, compact):
    pad = 1 if compact else 4
    normal = ParagraphStyle("body", fontSize=8, leading=9 if compact else 10,
                            textColor=HexColor("#193934"))

    def cell(value):
        return Paragraph(escape(str(value or "-")).replace("\n", "<br/>"), normal)

    def table(rows, fractions, size=width, style=()):
        return Table(rows, colWidths=[size * f for f in fractions], style=[
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("TEXTCOLOR", (0, 0), (-1, -1), GREEN),
            ("LEADING", (0, 0), (-1, -1), normal.leading),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), pad),
            ("BOTTOMPADDING", (0, 0), (-1, -1), pad),
            ("LINEBELOW", (0, 0), (-1, -1), .35, "#DCE7E3"),
            *style,
        ])

    def title(label):
        return table([[label]], [1], style=[
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("BACKGROUND", (0, 0), (-1, 0), "#E2F1EA")])

    blocks = []

    def add(*tables, right=False):
        sizes = [t.wrap(width, H) for t in tables]
        offsets = [width - sizes[0][0]] if right else [0, width - sizes[-1][0]]
        blocks.append(([(t, x, h) for t, x, (_, h) in zip(tables, offsets, sizes)], max(h for _, h in sizes)))

    add(table([[heading]], [1], style=[
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("LEADING", (0, 0), (-1, -1), 14),
        ("FONTNAME", (0, 0), (0, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (0, 0), 11)]))
    add(title("Customer Information"))
    add(table([
        ["Name", cell(data["customer"]), "Phone", cell(data["phone"])],
        ["Customer address", cell(data["address"]), "Event date", cell(data["event"])],
        ["Event address", cell(data["venue"]), "Delivery date", cell(data["delivery"])],
        ["Reference", cell(data["reference"]), "Special notes", cell(data["notes"])],
    ], [.16, .34, .15, .35]))
    blocks.append(([], 2 * normal.leading))
    add(title("Items Details"))
    rows = []
    for line in data["lines"]:
        total = (Decimal(line["qty"]) * Decimal(line["rate"])).quantize(
            Decimal(".01"), ROUND_HALF_UP)
        rows.append([cell(line["name"]), cell(f'{line["qty"]} {line["unit"]}'),
                     cell(money(line["rate"])), cell(money(total))])

    split = compact and len(rows) > 32
    count = (len(rows) + 1) // 2 if split else len(rows)
    header = ["Item", "Qty & Unit", "Rate", "Line Total"]
    add(*(table([header] + rows[i:i+count], [.36, .19, .2, .25],
                (width - 10) / 2 if split else width, [
                    ("BACKGROUND", (0, 0), (-1, 0), GREEN),
                    ("TEXTCOLOR", (0, 0), (-1, 0), "#FFFFFF"),
                ]) for i in range(0, len(rows), count)))

    totals = [["Amount Summary", ""], ["Subtotal", money(data.get("subtotal", data["total"]))]]
    if Decimal(data.get("discount", 0)):
        totals.append(["Discount", money(data["discount"])])
    totals.extend([key.title(), money(data[key])] for key in ("total", "advance", "remaining"))
    blocks.append(([], 2 * normal.leading))
    add(table(totals, [.5, .5], 224, [
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("BACKGROUND", (0, 0), (-1, 0), "#E2F1EA"),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
    ]), right=True)
    centered = ParagraphStyle("centered", parent=normal, alignment=1)
    add(table([[Paragraph("Created by: " + escape(creator), centered)]], [1]))
    remaining, received = Decimal(data["remaining"]), Decimal(data["advance"])
    if not remaining or received:
        label = "PARTIAL PAYMENT" if remaining else "FULL PAID"
        message = (f"Received: {money(received)}    |    Remaining: {money(remaining)}"
                   if remaining else "Thank you for your payment / business!")
        add(table([[label], [message]], [1], style=[
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("FONTNAME", (0, 0), (0, 0), "Helvetica-Bold"),
            ("BACKGROUND", (0, 0), (0, 0), "#FFF0D4" if remaining else "#DFF4EB"),
        ]))
    return blocks


def render(data, heading, creator):
    output = BytesIO()
    page = Canvas(output, pagesize=A4)
    page.setTitle("KN KITCHEN | " + heading)
    page.saveState()
    page.setFillAlpha(.065)
    page.drawImage(str(ASSETS / "KN-LOGO.png"), W/2-200, H/2-150, 400, 300,
                   preserveAspectRatio=True, mask="auto")
    page.restoreState()

    scale = 1
    compact = False
    while True:
        banner = 70 if compact else 96
        top = H - MARGIN - banner - 8
        blocks = layout(data, heading, creator, WIDTH / scale, compact)
        height = sum(h for _, h in blocks) * scale
        if height <= top - 76:
            break
        if compact:
            scale *= min(.98, ((top - 76) / height) ** .55)
        compact = True

    page.drawImage(str(ASSETS / "banner.jpeg"), MARGIN, top + 8, WIDTH, banner,
                   preserveAspectRatio=True)
    page.saveState()
    page.translate(MARGIN, top)
    page.scale(scale, scale)
    y = 0
    for tables, h in blocks:
        for table, x, measured in tables:
            table.drawOn(page, x, y - measured)
        y -= h
    page.restoreState()

    page.setStrokeColor(HexColor(GREEN))
    page.line(MARGIN, 64, W-MARGIN, 64)
    page.setFillColor(HexColor(GREEN))
    page.setFont("Helvetica-Bold", 8)
    page.drawString(MARGIN, 51, "Bank: Bank Al Habib")
    page.drawRightString(W-MARGIN, 51, "Acc Title: KN KITCHEN")
    page.setFont("Helvetica", 8)
    page.drawString(MARGIN, 39, "IBAN: PK42BAHL1018098102833001")
    page.drawRightString(W-MARGIN, 39, "ACC: 10180981028330012")
    page.setFont("Helvetica", 7)
    page.setFillColor(HexColor("#64776F"))
    page.drawCentredString(W/2, 21, CREDIT)
    page.save()
    return output.getvalue()
