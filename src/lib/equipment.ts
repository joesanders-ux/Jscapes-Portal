import "server-only";
import { db } from "./db";
import type { ChecklistKey } from "./equipment-shared";
import { CHECKLISTS } from "./equipment-shared";
import { addDays, addMonths, startOfMonth, todayLondon } from "./dates";

/** Last day of the month containing `ymd`. */
const endOfMonth = (ymd: string) => addDays(addMonths(ymd, 1), -1);

export type FormDue = { form: ChecklistKey; lastChecked: string | null; doneThisMonth: boolean; due: string; overdue: boolean };

/**
 * When each of the three checks (Hand tools, Lawn mowers, Petrol equipment) is next due. Not every item is
 * checked every month: it is the form that must be completed once a calendar month, for any equipment.
 *   * Done this month: next due by the end of next month.
 *   * Not done this month: due by the end of this month.
 *   * Overdue: nothing recorded in the previous month or since. A form never recorded is due by the end
 *     of this month, and is not counted overdue until a month has been missed.
 * Months are UK time. Older checks with no checklist saved count under their equipment's category.
 */
export async function equipmentFormsDue(): Promise<FormDue[]> {
  const { rows } = await db().query<{ form: string; last: string }>(
    `SELECT COALESCE(c.checklist, e.category) AS form,
            to_char(max(c.checked_at AT TIME ZONE 'Europe/London'), 'YYYY-MM-DD') AS last
       FROM equipment_checks c JOIN equipment e ON e.id = c.equipment_id
      GROUP BY 1`
  );
  const last = new Map(rows.map((r) => [r.form, r.last]));
  const today = todayLondon();
  const thisMonth = startOfMonth(today);
  const prevMonth = addMonths(thisMonth, -1);
  return CHECKLISTS.map((form) => {
    const lastChecked = last.get(form) ?? null;
    const doneThisMonth = lastChecked !== null && lastChecked >= thisMonth;
    return {
      form,
      lastChecked,
      doneThisMonth,
      due: doneThisMonth ? endOfMonth(addMonths(thisMonth, 1)) : endOfMonth(thisMonth),
      overdue: lastChecked !== null && lastChecked < prevMonth,
    };
  });
}

export type OpenFault = { id: string; equipment_id: string; name: string; description: string; reported_at: Date; reported_by: string | null };

/** Faults not yet marked fixed, oldest first. */
export async function openFaults(): Promise<OpenFault[]> {
  const { rows } = await db().query<OpenFault>(
    `SELECT f.id, f.equipment_id, e.name, f.description, f.reported_at, u.name AS reported_by
       FROM equipment_faults f JOIN equipment e ON e.id = f.equipment_id LEFT JOIN users u ON u.id = f.reported_by
      WHERE f.resolved_at IS NULL ORDER BY f.reported_at`
  );
  return rows;
}

/** Equipment added in the last 30 days (newest first), for the dashboard tile. */
export async function recentEquipment(): Promise<{ id: string; name: string; created_at: Date }[]> {
  const { rows } = await db().query<{ id: string; name: string; created_at: Date }>(
    "SELECT id, name, created_at FROM equipment WHERE active AND created_at >= now() - interval '30 days' ORDER BY created_at DESC"
  );
  return rows;
}
