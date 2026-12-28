import Link from "next/link";
import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { NotificationMenu, type MenuNotification } from "./NotificationMenu";
import { SideNav } from "./SideNav";
import { SettingsLink } from "./SettingsLink";
import { signOut } from "@/app/signin/actions";
import type { SessionUser } from "@/lib/auth";

// Only sections that exist are linked. Add entries as sections are built.
const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/accidents", label: "Accidents and Reporting" },
  { href: "/health-safety", label: "Health and Safety" },
  { href: "/vans", label: "Van Compliance" },
  { href: "/equipment", label: "Equipment Maintenance" },
  { href: "/stock", label: "Stock" },
  { href: "/weed-spraying", label: "PA6 Weed Spraying" },
  { href: "/availability", label: "Availability" },
  { href: "/shifts", label: "Shifts" },
  { href: "/policies", label: "Policies and Handbooks" },
  { href: "/training", label: "SOP & Training" },
  { href: "/job-images", label: "Job Images" },
];

/**
 * Navigation, in two forms that swap at the `lg` breakpoint (1024px):
 *  - below it: a top bar with a hamburger menu
 *  - at and above it: a fixed sidebar down the left of the page
 * The light-green focus ring keeps keyboard focus visible on the dark background.
 */
export function Nav({ user, unread, notifications }: { user: SessionUser; unread: number; notifications: MenuNotification[] }) {
  // Lawn Calculator, Timesheets, Manager Dashboard and Settings are for administrators only. Settings sits with the person's name at the bottom, not in the list.
  const links = user.role === "admin" ? [...LINKS, { href: "/lawn-calculator", label: "Lawn Calculator" }, { href: "/timesheets", label: "Timesheets" }, { href: "/manager", label: "Manager Dashboard" }] : LINKS;
  const settings = user.role === "admin" ? { href: "/settings/users", label: "Settings" } : undefined;
  const userLabel = `${user.name} (${user.role === "admin" ? "Admin" : "Staff"})`;

  return (
    <>
      {/* Phones and small tablets. `relative` anchors the dropdown panel under the bar. */}
      <header className="relative bg-header text-header-ink lg:hidden [&_:focus-visible]:outline-brand">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <Link href="/" aria-label="Dashboard"><Logo height={32} /></Link>
          <div className="flex items-center gap-1">
          <NotificationMenu unread={unread} notifications={notifications} />
          <MobileMenu links={links} userLabel={userLabel} footerLink={settings}>
            <form action={signOut}>
              <button className="w-full rounded-lg border border-white/40 px-3 py-2.5 font-medium hover:bg-white/10">Sign out</button>
            </form>
          </MobileMenu>
          </div>
        </div>
      </header>

      {/* Large screens: sidebar. Stays in view while the page scrolls. */}
      <aside className="hidden bg-header text-header-ink lg:sticky lg:top-0 lg:z-40 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col [&_:focus-visible]:outline-brand">
        <div className="flex items-center justify-between gap-2 py-6 pl-6 pr-3">
          <Link href="/" aria-label="Dashboard" className="block"><Logo height={40} /></Link>
          <NotificationMenu unread={unread} notifications={notifications} />
        </div>
        <SideNav links={links} />
        <div className="border-t border-white/15 p-4">
          {/* A long name is cut short with an ellipsis rather than wrapping */}
          <p className="truncate text-sm opacity-80" title={userLabel}>{userLabel}</p>
          {settings && <SettingsLink link={settings} />}
          <form action={signOut} className="mt-3">
            <button className="w-full whitespace-nowrap rounded-full border border-white/60 px-3 py-2 text-sm font-medium hover:bg-white/10">Sign out</button>
          </form>
        </div>
      </aside>
    </>
  );
}
