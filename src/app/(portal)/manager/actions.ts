"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { isYmd, todayLondon } from "@/lib/dates";
import { METRIC_KEYS, METRICS, MAX_COUNT, isRange } from "@/lib/manager-shared";
import { serviceM8Configured, syncServiceM8 } from "@/lib/manager";

const PAGE = "/manager";
const back = (fd: FormData, q: string) => {
  const r = fd.get("range");
  return `${PAGE}?${isRange(r) ? `range=${r}&` : ""}${q}`;
};

/**
 * Admin only: save the figures for one day. Each box left empty is left as it was. Appointments and visits are only
 * entered by hand when ServiceM8 is not connected (otherwise ServiceM8 provides them). Every rule is re-checked here.
 */
export async function saveFigures(fd: FormData) {
  const admin = await requireAdmin();
  const day = String(fd.get("day") ?? "");
  if (!isYmd(day)) redirect(back(fd, "error=day&open=1"));
  if (day > todayLondon()) redirect(back(fd, "error=future&open=1"));

  const metric: string[] = [];
  const counts: number[] = [];
  for (const m of METRIC_KEYS) {
    if (METRICS[m].entry === "servicem8" && serviceM8Configured()) continue;
    const raw = String(fd.get(`m_${m}`) ?? "").trim();
    if (raw === "") continue;
    if (!/^\d{1,6}$/.test(raw) || Number(raw) > MAX_COUNT) redirect(back(fd, `error=number&open=1`));
    metric.push(m);
    counts.push(Number(raw));
  }
  if (metric.length === 0) redirect(back(fd, "error=empty&open=1"));

  await db().query(
    `INSERT INTO manager_metric_days (metric, day, count, source, updated_by)
     SELECT t.m, $1::date, t.c, 'manual', $2 FROM unnest($3::text[], $4::int[]) AS t(m, c)
     ON CONFLICT (metric, day) DO UPDATE SET count = EXCLUDED.count, source = 'manual', updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [day, admin.id, metric, counts]
  );
  revalidatePath(PAGE);
  redirect(back(fd, "done=saved"));
}

/** Admin only: ask ServiceM8 for the latest appointments and visits now. */
export async function syncNow(fd: FormData) {
  await requireAdmin();
  const r = await syncServiceM8();
  revalidatePath(PAGE);
  redirect(back(fd, r.ok ? "done=synced" : "error=sync"));
}
