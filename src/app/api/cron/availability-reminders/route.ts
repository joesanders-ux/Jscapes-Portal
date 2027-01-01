import { sendAvailabilityPrompts } from "@/lib/availability";
import { sendVanDateReminders } from "@/lib/vans";
import { sendRenewalReminders } from "@/lib/reminders";
import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";

/**
 * Optional: lets a scheduler (for example a Railway cron job) send the availability and van date reminders on time
 * even when nobody has the portal open. Call it with the header  Authorization: Bearer <CRON_SECRET>  where CRON_SECRET
 * is a Railway variable you choose. Without CRON_SECRET set, this address does nothing at all.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret ?? "");
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Not found", { status: 404 });
  const availability = await sendAvailabilityPrompts(true);
  await sendVanDateReminders(true);
  await sendRenewalReminders(true);
  return Response.json({ ok: true, availability });
}
