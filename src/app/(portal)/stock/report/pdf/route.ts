import { getSessionUser } from "@/lib/auth";
import { todayLondon } from "@/lib/dates";
import { categoryOrder, groupItems, itemQuarters, offListQuarters, orderRequests } from "@/lib/stock-report";
import { buildStockReportPdf } from "@/lib/stock-report-pdf";

export const dynamic = "force-dynamic";

// The Stock report as a branded PDF, in the same style as the timesheet PDF. Administrators only: anyone else gets a plain 404.
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });

  const q = new URL(req.url).searchParams;
  const thisYear = Number(todayLondon().slice(0, 4));
  const y = Number(q.get("year"));
  const year = Number.isInteger(y) && y >= 2000 && y <= thisYear ? y : thisYear;

  const items = groupItems(await itemQuarters(year));
  const present = categoryOrder(items.map((i) => i.category || "No category"));
  const asked = q.get("category") ?? "";
  const category = present.includes(asked) ? asked : "";
  const shown = category ? [category] : present;

  const generatedAt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" })
    .format(new Date()).replace(", ", " ");
  const bytes = await buildStockReportPdf({
    year,
    categoryLabel: category || "All categories",
    categories: shown.map((name) => ({ name, items: items.filter((i) => (i.category || "No category") === name) })),
    offList: category ? [] : await offListQuarters(year),
    orders: await orderRequests(year, category),
    generatedBy: user.name,
    generatedAt,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="stock-report-${year}${category ? `-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.pdf"`,
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
