import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

// A spreadsheet (CSV) of the spraying records, for administrators. ?month=YYYY-MM and ?operator=<id> narrow it down.
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  // Stops a spreadsheet treating text that starts with = + - @ as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.get("month") ?? "") ? `${q.get("month")}-01` : null;
  const operator = /^[0-9a-f-]{36}$/i.test(q.get("operator") ?? "") ? q.get("operator") : null;

  const { rows } = await db().query(
    `SELECT sprayed_on::text AS day, to_char(start_time, 'HH24:MI') AS start, operator_name, certificate_no, site, target, area_m2::text AS area, product,
            mapp_number, dose_rate, amount_used::text || ' ' || amount_unit AS amount, water_litres::text AS water, equipment, wind, temperature_c,
            dry_conditions, near_water, ppe_worn, signs_displayed, notes
       FROM spray_logs
      WHERE ($1::date IS NULL OR (sprayed_on >= $1::date AND sprayed_on < $1::date + interval '1 month'))
        AND ($2::uuid IS NULL OR operator_id = $2)
      ORDER BY sprayed_on, start_time, created_at`,
    [month, operator]
  );
  const head = ["Date", "Start time", "Operator", "PA6 certificate", "Site", "Weeds or reason", "Area treated (m2)", "Product", "MAPP number", "Dose rate", "Amount used", "Water (litres)", "Equipment", "Wind", "Temperature (C)", "Dry", "Near water", "PPE worn", "Signs put up", "Notes"];
  const yn = (b: boolean) => (b ? "Yes" : "No");
  const lines = [head.map(cell).join(",")];
  for (const r of rows) {
    lines.push([r.day, r.start, r.operator_name, r.certificate_no, r.site, r.target, r.area, r.product, r.mapp_number, r.dose_rate, r.amount, r.water, r.equipment, r.wind, r.temperature_c, yn(r.dry_conditions), yn(r.near_water), yn(r.ppe_worn), yn(r.signs_displayed), r.notes].map(cell).join(","));
  }
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pa6-weed-spraying-logbook.csv"`, "Cache-Control": "private, no-store" },
  });
}
