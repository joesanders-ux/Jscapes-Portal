import { requireUser } from "@/lib/auth";
import { PortalShell } from "@/components/PortalShell";
import { sendVanDateReminders } from "@/lib/vans";
import { sendRenewalReminders } from "@/lib/reminders";
import { sendAvailabilityPrompts } from "@/lib/availability";
import { UpdateNotice } from "@/components/UpdateNotice";
import { BUILD_ID } from "@/lib/build-id";
import { unreadNotificationCount, unreadNotifications } from "@/lib/shifts";

export const dynamic = "force-dynamic";

// Every page in this group requires sign-in.
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Van road tax / MOT / service / insurance reminders (14 days, 7 days and on the day), and the same for the yearly ICO and insurance renewals. Never allowed to stop a page loading.
  if (user.role === "admin") {
    await sendVanDateReminders().catch(() => {});
    await sendRenewalReminders().catch(() => {});
  }
  // Prompts for anyone who has not entered next month's availability (in-app, and by email if email is set up).
  await sendAvailabilityPrompts().catch(() => {});
  const [unread, list] = await Promise.all([unreadNotificationCount(user.id), unreadNotifications(user.id)]);
  // Pre-formatted here (UK time) so the browser only has to show it.
  const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const notifications = list.map((n) => ({ id: n.id, message: n.message, link: n.link, when: fmt.format(n.created_at), completed: n.completed }));
  return (
    <>
      <PortalShell user={user} unread={unread} notifications={notifications}>{children}</PortalShell>
      <UpdateNotice buildId={BUILD_ID} />
    </>
  );
}
