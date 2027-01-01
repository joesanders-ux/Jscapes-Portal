import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { QUARTERS, quarterLines, type ItemSummary, type OffListQuarter, type OrderRequestRow } from "./stock-report";

// A4 landscape, in points. Same look as the timesheet PDF: brand ink and green-tinted header bands, logo top right.
const W = 842;
const H = 595;
const M = 40;

const INK = rgb(0.16, 0.18, 0.19); // #282D30
const MUTED = rgb(0.4, 0.43, 0.45);
const LINE = rgb(0.8, 0.82, 0.83);
const HEAD = rgb(0.9, 0.96, 0.94); // brand-soft
const BRAND = rgb(0.22, 0.73, 0.53); // #38BB86

/** The built-in PDF fonts only cover Latin-1, so anything else is replaced rather than crashing. */
const safe = (s: string) => s.replace(/[^\x20-\x7E -ÿ]/g, "?");

function fit(font: PDFFont, text: string, size: number, width: number): string {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > width) t = t.slice(0, -1);
  return `${t}...`;
}

async function loadLogo(): Promise<Buffer | null> {
  try {
    return await readFile(path.join(process.cwd(), "public", "logo.png"));
  } catch {
    return null;
  }
}

export type StockPdfInput = {
  year: number;
  categoryLabel: string; // "All categories" or one
  categories: { name: string; items: ItemSummary[] }[];
  offList: OffListQuarter[];
  orders: OrderRequestRow[];
  generatedBy: string;
  generatedAt: string;
};

const fmt = (n: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n);

export async function buildStockReportPdf(input: StockPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Jscapes stock report ${input.year}`);
  pdf.setProducer("Jscapes Staff Portal");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = await loadLogo();
  const logo = logoBytes ? await pdf.embedPng(logoBytes) : null;
  const LOGO_H = 36;

  let page!: PDFPage;
  let y = 0;
  const text = (t: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; right?: number } = {}) => {
    const f = o.bold ? bold : font;
    const size = o.size ?? 9;
    const s = safe(t);
    const px = o.right !== undefined ? o.right - f.widthOfTextAtSize(s, size) : x;
    page.drawText(s, { x: px, y: yy, size, font: f, color: o.color ?? INK });
  };
  const rule = (yy: number) => page.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness: 0.5, color: LINE });

  const newPage = (heading: string) => {
    page = pdf.addPage([W, H]);
    text("Jscapes Stock Report", M, H - M, { size: 16, bold: true });
    text(`${input.year}, ${input.categoryLabel}`, M, H - M - 18, { size: 11 });
    text(`Generated ${input.generatedAt} by ${input.generatedBy}`, M, H - M - 32, { size: 8, color: MUTED });
    if (logo) {
      const w = (logo.width / logo.height) * LOGO_H;
      page.drawImage(logo, { x: W - M - w, y: H - M - LOGO_H + 14, width: w, height: LOGO_H });
    }
    page.drawRectangle({ x: M, y: H - M - 42, width: 60, height: 2, color: BRAND });
    text("Confidential: for internal use. Administrators only.", M, M - 20, { size: 8, color: MUTED });
    text(heading, M, H - M - 62, { size: 12, bold: true });
    y = H - M - 80;
  };

  // ---- Items: stock level, orders, received and used for each quarter
  const ITEM_W = 150;
  const QW = 128;
  const TOTAL_W = W - 2 * M - ITEM_W - QW * 4;
  const itemHead = () => {
    page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 17, color: HEAD });
    text("Item", M + 4, y, { bold: true });
    QUARTERS.forEach((q, i) => text(`${q.label} (${q.months})`, M + ITEM_W + QW * i + 4, y, { bold: true, size: 8 }));
    text(`Used in ${input.year}`, M + ITEM_W + QW * 4 + 4, y, { bold: true, size: 8 });
    y -= 17;
  };

  newPage("How to read this report");
  // Bullet points, each wrapped onto as many lines as it needs. The bullet hangs to the left of the text.
  const notes = [
    "Quarters are calendar quarters: Q1 January to March, Q2 April to June, Q3 July to September, Q4 October to December.",
    "Stock is how many are in stock. For the quarter in progress it is the stock now. For an earlier quarter it is the latest stock take by the end of that quarter, and the report says when that count was done. 'Up' and 'down' compare with the previous quarter.",
    "Orders are the requests made in the quarter. Received is what arrived in the quarter.",
    "Used = the stock take before the quarter + what was received in between - the latest stock take in the quarter. It shows 'not known' when no stock take was done.",
    "Every time an administrator uses Update quantity (or adds an item) it is recorded as a stock take with its date, so do the quarterly stock take with Update quantity on each item.",
    "Counts from before this report existed are not known. Each item's quantity when the report was introduced was taken as its first count, so usage appears from the next stock take onwards.",
  ];
  const BULLET_INDENT = 12;
  const wrap = (t: string, size: number, width: number): string[] => {
    const lines: string[] = [];
    let cur = "";
    for (const word of safe(t).split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && font.widthOfTextAtSize(next, size) > width) { lines.push(cur); cur = word; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  for (const n of notes) {
    page.drawCircle({ x: M + 4, y: y + 3, size: 1.6, color: INK });
    for (const line of wrap(n, 9, W - 2 * M - BULLET_INDENT)) { text(line, M + BULLET_INDENT, y, { size: 9 }); y -= 12; }
    y -= 4;
  }
  y -= 8;

  if (input.categories.length === 0) text("There are no stock items yet.", M, y, { color: MUTED });

  for (const cat of input.categories) {
    // The heading is kept with at least the first row.
    if (y < M + 130) newPage(`${cat.name}`);
    else { text(cat.name, M, y, { size: 12, bold: true }); y -= 14; }
    const orders = QUARTERS.map((q) => cat.items.reduce((a, i) => a + i.q[q.n].orders, 0));
    text(`Orders raised: ${QUARTERS.map((q, k) => `${q.label} ${orders[k]}`).join(", ")} (${orders.reduce((a, b) => a + b, 0)} in ${input.year})`, M, y, { size: 8.5, color: MUTED });
    y -= 16;
    itemHead();
    for (const item of cat.items) {
      const cells = QUARTERS.map((q) => quarterLines(item, q.n));
      const rowH = Math.max(...cells.map((c) => c.length)) * 10 + 8;
      if (y - rowH < M + 8) { newPage(`${cat.name} (continued)`); itemHead(); }
      const top = y;
      text(fit(bold, item.name, 9, ITEM_W - 8), M + 4, top, { bold: true });
      if (item.unit) text(fit(font, `counted in ${item.unit}`, 7, ITEM_W - 8), M + 4, top - 10, { size: 7, color: MUTED });
      cells.forEach((lines, qi) => {
        lines.forEach((l, li) => {
          const size = l.tone === "muted" ? 7 : 8;
          text(fit(l.tone === "strong" ? bold : font, l.text, size, QW - 8), M + ITEM_W + QW * qi + 4, top - li * 10, { size, bold: l.tone === "strong", color: l.tone === "muted" ? MUTED : INK });
        });
      });
      const known = [1, 2, 3, 4].map((n) => item.q[n].used).filter((u): u is number => u !== null);
      const totalText = known.length ? `${fmt(known.reduce((a, b) => a + b, 0))}${item.unit ? ` ${item.unit}` : ""}` : "not known";
      text(fit(known.length ? bold : font, totalText, 8, TOTAL_W - 8), M + ITEM_W + QW * 4 + 4, top, { size: 8, bold: known.length > 0, color: known.length ? INK : MUTED });
      rule(top - rowH + 6);
      y -= rowH;
    }
    y -= 14;
  }

  // ---- Requests for things not on the list
  if (input.offList.length > 0) {
    newPage("Not on the list (or since removed)");
    page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 17, color: HEAD });
    text("What was asked for", M + 4, y, { bold: true });
    QUARTERS.forEach((q, i) => text(q.label, M + 250 + 130 * i + 4, y, { bold: true }));
    y -= 17;
    const names = Array.from(new Set(input.offList.map((o) => o.name.toLowerCase())));
    for (const key of names) {
      if (y < M + 20) { newPage("Not on the list (continued)"); }
      const mine = input.offList.filter((o) => o.name.toLowerCase() === key);
      text(fit(bold, mine[0].name, 9, 240), M + 4, y, { bold: true });
      QUARTERS.forEach((q, i) => {
        const m = mine.find((o) => o.quarter === q.n);
        text(m ? `${m.orders} ${m.orders === 1 ? "order" : "orders"}, ${fmt(m.requested)} asked for` : "-", M + 250 + 130 * i + 4, y, { size: 8 });
      });
      rule(y - 5);
      y -= 17;
    }
  }

  // ---- Every order request in the year
  newPage("Order requests");
  const ocols = [
    { x: M, w: 62, l: "Requested" }, { x: M + 62, w: 120, l: "Requested by" }, { x: M + 182, w: 210, l: "Item" },
    { x: M + 392, w: 110, l: "Category" }, { x: M + 502, w: 60, l: "Quantity" }, { x: M + 562, w: 70, l: "Status" }, { x: M + 632, w: 130, l: "Note" },
  ];
  const ohead = () => {
    page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 17, color: HEAD });
    ocols.forEach((c) => text(c.l, c.x + 4, y, { bold: true, size: 8 }));
    y -= 17;
  };
  ohead();
  if (input.orders.length === 0) text("No order requests were made in this year.", M + 4, y, { color: MUTED });
  for (const o of input.orders) {
    if (y < M + 14) { newPage("Order requests (continued)"); ohead(); }
    const vals = [o.requestedOn, o.requestedBy, o.item, o.category, fmt(o.quantity), o.status.charAt(0).toUpperCase() + o.status.slice(1), o.note];
    ocols.forEach((c, i) => text(fit(font, vals[i], 8, c.w - 8), c.x + 4, y, { size: 8 }));
    rule(y - 5);
    y -= 15;
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, { x: W - M - font.widthOfTextAtSize(label, 8), y: M - 20, size: 8, font, color: MUTED });
  });
  return pdf.save();
}
