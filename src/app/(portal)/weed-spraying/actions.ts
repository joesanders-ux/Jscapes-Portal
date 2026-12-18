"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { isYmd, todayLondon } from "@/lib/dates";
import { EQUIPMENT, isUnit, isWind, parseNum } from "@/lib/spray-shared";

export type SprayState = { error?: string };

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().replace(/\r\n/g, "\n").slice(0, max);
const yesNo = (v: FormDataEntryValue | null): boolean | null => (v === "yes" ? true : v === "no" ? false : null);

/**
 * Anyone signed in can add a spraying record. The operator is always the signed-in person, never taken from the form.
 * Every rule is re-checked here, whatever the browser did.
 */
export async function addSprayLog(_prev: SprayState, fd: FormData): Promise<SprayState> {
  const user = await requireUser();

  const day = String(fd.get("sprayed_on") ?? "");
  const time = String(fd.get("start_time") ?? "");
  if (!isYmd(day)) return { error: "Enter the date of the spraying." };
  if (day > todayLondon()) return { error: "The date cannot be in the future." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Enter the start time." };

  const site = text(fd, "site", 150);
  const target = text(fd, "target", 150);
  const product = text(fd, "product", 100);
  const doseRate = text(fd, "dose_rate", 100);
  const equipment = text(fd, "equipment", 60);
  if (!site) return { error: "Enter the site or location." };
  if (!target) return { error: "Enter the weeds or reason for spraying." };
  if (!product) return { error: "Enter the product used." };
  if (!doseRate) return { error: "Enter the dose rate." };
  if (!(EQUIPMENT as readonly string[]).includes(equipment)) return { error: "Choose the equipment used." };

  const area = parseNum(fd.get("area_m2"), 10_000_000);
  if (area === null) return { error: "Enter the area treated in square metres (a number above 0, up to 2 decimal places)." };
  const amount = parseNum(fd.get("amount_used"), 1_000_000);
  if (amount === null) return { error: "Enter how much product was used (a number above 0)." };
  const unit = fd.get("amount_unit");
  if (!isUnit(unit)) return { error: "Choose the unit for the product used." };
  const waterRaw = String(fd.get("water_litres") ?? "").trim();
  const water = waterRaw === "" ? null : parseNum(waterRaw, 1_000_000);
  if (waterRaw !== "" && water === null) return { error: "Water volume must be a number of litres above 0, or left empty." };

  const wind = fd.get("wind");
  if (!isWind(wind)) return { error: "Choose the wind conditions." };
  const tempRaw = String(fd.get("temperature_c") ?? "").trim();
  let temp: number | null = null;
  if (tempRaw !== "") {
    if (!/^-?\d{1,2}$/.test(tempRaw) || Number(tempRaw) < -30 || Number(tempRaw) > 50) return { error: "Temperature must be a whole number of degrees C, or left empty." };
    temp = Number(tempRaw);
  }
  const dry = yesNo(fd.get("dry_conditions"));
  const nearWater = yesNo(fd.get("near_water"));
  const ppe = yesNo(fd.get("ppe_worn"));
  const signs = yesNo(fd.get("signs_displayed"));
  if (dry === null || nearWater === null || ppe === null || signs === null) return { error: "Answer every Yes or No question." };

  const notes = text(fd, "notes", 1500);
  // The things that need explaining are explained, not just ticked.
  if (wind === "strong" && !notes) return { error: "The wind was strong. Explain in Notes why the spraying went ahead." };
  if (nearWater && !notes) return { error: "Sprayed near a watercourse or drain. Say in Notes what precautions were taken." };
  if (!dry && !notes) return { error: "It was not dry. Say in Notes how rain was ruled out or why spraying went ahead." };
  if (!ppe && !notes) return { error: "PPE was not worn. Say in Notes why." };

  await db().query(
    `INSERT INTO spray_logs (sprayed_on, start_time, operator_id, operator_name, certificate_no, site, target, area_m2, product, mapp_number,
                             dose_rate, amount_used, amount_unit, water_litres, equipment, wind, temperature_c, dry_conditions, near_water,
                             ppe_worn, signs_displayed, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
    [day, time, user.id, user.name, text(fd, "certificate_no", 40), site, target, area, product, text(fd, "mapp_number", 30),
     doseRate, amount, unit, water, equipment, wind, temp, dry, nearWater, ppe, signs, notes]
  );
  revalidatePath("/weed-spraying");
  redirect("/weed-spraying?done=added");
}

/**
 * Admin only: permanently delete one record. For test entries and genuine mistakes only: pesticide use records are a legal
 * record that must be kept, so the page asks for confirmation first.
 */
export async function deleteSprayLog(id: string) {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/weed-spraying");
  await db().query("DELETE FROM spray_logs WHERE id = $1", [id]);
  revalidatePath("/weed-spraying");
  redirect("/weed-spraying?done=deleted");
}
