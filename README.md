# Jscapes Staff Portal

Internal portal for Jscapes staff and administrators, intended for https://staff.jscapesgls.com.
It is a separate app from the public website (jscapesgls.com) and does not touch it.

**Stack:** Next.js 14 (App Router) + TypeScript, PostgreSQL (`pg`), Tailwind CSS driven by brand tokens.

## Status

Built:
- Scaffold, brand tokens (`src/app/globals.css`: #282D30, #38BB86, white) and logo (`public/logo.png`)
- **Sign-in:** email + password and Google, invite-only (no public sign-up); database-backed sessions;
  5 wrong passwords locks the account for 15 minutes
- **Settings > Users (admins):** add users, copy a one-time invite link to send yourself, reset sign-in with a new link,
  change role, deactivate/reactivate (deactivating signs them out immediately)
- Dashboard with team bulletin (posting a bulletin, or adding new equipment, sends an in-app notification to every other active person, shown on the bell; deleting the post or item removes those notifications); Team calendar (week/month, four event types)
- **Health and Safety** (visible to everyone): admins upload PDFs and new versions; staff open them. One version is marked
  current, previous versions are kept. Admins can archive a document (hidden from staff, nothing deleted) and restore it.
  Files are served only to signed-in users
- **Policies and Handbooks** (visible to everyone): same model as Health and Safety (admin-only upload, new versions, archive/restore;
  previous versions kept). Each document is a Policy or a Handbook. Staff read it inside the portal in the browser's built-in PDF viewer
  (page `/policies/<id>`), with "Open full screen" and "Download PDF" links as a fallback because some phones only show the first page
  in an embedded viewer. Files are served only to signed-in users; staff get nothing for archived documents
- **Job Images** (visible to everyone): anyone signed in can upload JPEG/PNG/WebP photos (up to 10 at a time, 10 MB each) with a job
  date, optional job reference, description and operator notes. Images are grouped by week (Monday to Sunday) with Previous / This week /
  Next, a jump-to-date control and an all-weeks search. Two layouts: Folders (one folder per job reference) and List (table). Each image
  has a page with edit and delete (only the person who added it, or an admin); downloads are per image or as a ZIP of a week or a job
  folder. Thumbnails are made at upload with the `sharp` package so browsing stays light. Files are served only to signed-in users.
  **Not built: any ServiceM8 import.** Its sync decisions are still to be confirmed, so nothing talks to ServiceM8 and no API key is used yet
- **Van Compliance** (visible to everyone; redesigned, migration 0036): a **Submit a check** button at the top right opens the check form as a pop-up
  (staff and admins; oil, tyres, lights, dashboard warnings, cleanliness, overall condition Poor/Moderate/Compliant, notes; any "No" needs an
  explanation). Admins get two tabs, **Vehicles** (first) and **Records** (filter by van, month, needs-attention). Vehicles shows a box for each vehicle
  with its make and model and registration (plus a text note if any dates are overdue or due within 30 days); **Add vehicle** is a pop-up. Clicking a box opens
  `/vans/<id>` (administrators only; staff get "not found"): four **Key dates** boxes (Road tax, MOT, Service, Insurance) each with the due date, a
  status in words and a symbol (Overdue / Due in n days / Not set) and an **Update** pop-up (date, a reminders tick box, Clear date); then **Previous checks**
  for that vehicle underneath. Edit vehicle (registration, make and model), Deactivate/Reactivate and a Submit a check button for that van are at the top.
  **Reminders:** every active administrator gets an in-app notification 30 days and again 14 days before a date (a date first entered inside 14 days
  gets the 14 day one only; an overdue date gets one saying so). Each is sent once per due date (`van_date_reminders`), only while the van is active and the
  tick box is on, and stays open (a "to do" with no Mark as read) until the date is updated or cleared, then shows a green tick. There is no timer in the
  app, so reminders are worked out when an administrator opens any page (at most every 10 minutes). The monthly check reminder is unchanged: a banner on the
  Dashboard and Van Compliance page lists any active van with no check this calendar month (UK time). Text-message reminders are not built yet
- **Equipment Maintenance** (visible to everyone) opens on a **Dashboard**: tiles for Next Equipment Check (due date) and Equipment Checks Overdue (number), and two buttons beneath: **Log new equipment** (opens the Add equipment form) and **Report faulty equipment**; open faults are listed below the buttons. Top right: **Complete a Check** (shows three cards - Hand tools, Lawn mowers, Petrol equipment - each with its status this month; choosing one shows that checklist form) and **Log spare part** (opens the Log a spare part form straight away, with an Equipment drop-down inside it; appends a dated line, with who logged it, to the item's spare parts). Below are the History and Equipment list tabs.
  Due rule (assumed, easy to change in `src/lib/equipment.ts`): each of the three forms is due once per calendar month. Done this month -> next due end of next month; not yet done -> due end of this month. Overdue = no check of that form in the previous month or since. A form never done is due end of this month and not overdue. The main portal dashboard reminder uses the same rule per form.
  Faults (table `equipment_faults`, migration 0022): any signed-in person can report a fault (text description) and add new equipment; other active admins get an in-app notification. Only admins can mark a fault fixed (with an optional note), edit or delete equipment; fixing a fault or deleting the item clears its notifications.
  Checks: anything not ticked (other than "Sharpening (if required)") is recorded as needing attention (notes required, up to 5 photos). History can be filtered by item, checklist, month and needs-attention.
  Equipment list: name, brand, model/serial, spare parts, manuals, pictures, notes.
  Check photos: up to 5 (JPEG, PNG or WebP, 10 MB each) next to Notes; they show as thumbnails in History and need the same persistent storage as the manuals. Anyone signed in can update an item's spare parts from the list or via Log spare part (it changes nothing else).
  Admins add, edit (admins click the pen icon on the right of an item to open the edit form, which has a tick-box per part - name/brand/model, spare parts, notes, manuals, pictures - so only the parts you tick are shown; as many as needed can be ticked and saved together), archive and restore equipment and add or remove manuals (up to 10 PDFs per item, table `equipment_manuals`, migration 0020, which moved any existing single manual across); staff can read the list and open manuals. New equipment is added only from the dashboard's Log new equipment button (the form comes back closed after saving). The Equipment list is a single list (grouped by category only when more than one is in use; archived items last, for admins). Each shows one line per item (name, brand, number of manuals and pictures, last check, and on the right how many times it has been checked) that opens to the full details; an item stays open after you save changes to it. A compact search box on the right of the tab row (Equipment list tab only) finds items by name, brand, model/serial, spare parts or notes (case-insensitive; Clear resets it). After any save on the Equipment pages (edit details, spare parts, archive, a submitted check) the form is rebuilt from the saved data, so file boxes and ticks come back empty and new files show in the list straight away. Admins can also add pictures to each item (up to 10, JPEG/PNG/WebP, checked by decoding, with thumbnails; migration 0019) and tick pictures to remove them; everyone signed in can see them. They use the same persistent storage as the manuals. Equipment cannot be deleted from the portal: admins use Archive to hide an item from the check form and reminders while keeping its history (Restore brings it back).
  Manuals need `FILES_DIR` (see Railway setup)
- **Notification bell** (top of the menu, everyone): shows the number of unread notifications beside the bell. Pressing it opens a list of what each one is for; the Dashboard still has the full panel. There is no "mark as read" (see Notifications and completion below). When anyone submits availability, every other active admin is notified, and the notification opens the Team availability calendar on that month; the calendar shows when each person last submitted. The count updates when a page loads.
- **Availability** (visible to everyone): Available / Not provided / Not available per day, up to a year ahead. Four tabs: My availability
  (week and month calendar), Submit availability (pick a month, mark days, submit; submitting LOCKS the days, and days left as Not provided are
  locked as Not provided), Change requests (staff ask for a change to locked days and give a reason; admins approve or decline, and approving
  updates the days) and, for admins, Team availability (week/month grid of everyone, with a count of who is available each day and who has not
  entered next month). Reminders are in-app: a Dashboard banner until next month is fully entered (marked overdue after the 15th). Change requests
  send an in-app notification to every administrator when made, and to the person when decided (with the admin's note); a withdrawn or decided
  request clears the administrators' notification. The admin Dashboard also shows a banner while requests are waiting. Text-message notifications are not built yet. ServiceM8 interaction is not built (still to be confirmed)
- **Shifts** (visible to everyone): admins plan a week at a time in the Planner (start and end time per person and day, with each person's
  availability shown beside it). Saving keeps shifts HIDDEN; "Save and publish this week" shows them to staff and sends each person an in-app
  notification. Changing a published shift hides it again until it is published. Staff see only their own published shifts, in week or month
  view, with times labelled approximate. Admins also get an All shifts tab (hidden shifts clearly marked). The Dashboard shows notifications
  (completed ones get a green tick) and, for admins, how many shifts are still hidden. One shift per person per day; shifts cannot run past midnight.
  Text-message notifications are not built yet
- **Timesheets** (administrators only; staff get "not found", on the page and the PDF link): hours per person per day, entered as numbers
  (0 to 24, quarter hours fine). Week, month and custom date-range views with Previous / Next / This week controls. The grid shows row and
  day totals; ranges over 42 days show totals only. "Export this period to PDF" downloads a payroll PDF with the Jscapes logo (`public/logo.png`) top right, dates as dd/mm/yyyy, the confidential note bottom left, totals by person, a full day-by-day breakdown for each person, then the daily grid
  for any period up to 366 days. Uses the `pdf-lib` package
  **People without a staff account:** the "People without a staff account" box adds someone by name (migration 0018, table `timesheet_people`).
  They get a row like everyone else (labelled "No staff account", and "(no account)" in the PDF), cannot sign in, and appear nowhere else in
  the portal. Names that match a staff account or another timesheet person are refused. "Remove from timesheet" takes them off the timesheet completely (grid, totals and PDF, for every period); saved hours are never deleted, and "Add back" restores them. The same box lists every active staff member, who can also be taken off the timesheet (migration 0021, `users.timesheet_hidden`; their account is untouched). Only people added without a staff account can be deleted for good, with a tick-box confirmation, which also deletes their saved hours
- PostgreSQL migrations and a demo-data seed

Not built yet: staff acknowledgement/signing of Health and Safety documents and policies,
ServiceM8 import for Job Images, section on/off switches, SMS notifications, ServiceM8 dashboard tiles, spraying and lawn-cutting calculators (formulas still to be provided).

## Local development

```bash
npm install
cp .env.example .env        # then edit DATABASE_URL
npm run migrate
npm run seed                # fictional demo data; prints one-time invite links for the demo users
npm run dev                 # http://localhost:3000, open an invite link to set a password
```

## Rules for contributors (and for Claude Code in this repo)

- No secrets, API keys or passwords in source code or Git. Use `.env` locally (git-ignored) and Railway variables in production.
- Enforce permissions on the server: every server action calls `requireUser()` or `requireAdmin()` from `src/lib/auth.ts`.
- All portal pages live under `src/app/(portal)/`, whose layout requires sign-in.
- Schema changes go in a new numbered file in `migrations/` (never edit an applied one).
- Colours come from the tokens in `globals.css`. Event types always show a text label and a symbol, not colour alone.
- Demo data only. Never commit real employee or customer data.
- No public self-registration. Invites are copied by an admin and sent by hand (no invite emails).

## Railway

Environment variables:

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | From the Railway PostgreSQL service (server-side only) |
| `APP_URL` | Yes | `https://staff.jscapesgls.com`. Builds invite links and the Google redirect address |
| `DATABASE_SSL` | If required | `true` only if your connection needs SSL |
| `FILES_DIR` | Yes, for uploads | Folder on a Railway Volume, e.g. `/data/uploads`. Without it, uploads are refused in production |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | For Google sign-in | Leave unset to hide the Google button |

`railway.json` runs `npm run migrate` before each deploy and starts the app with `npm start`.
Check in the Railway dashboard that the pre-deploy command is picked up.

Setup steps:
1. Push this repo to GitHub.
2. In Railway, create a project, add a PostgreSQL service, then add a service deploying from the GitHub repo.
3. Set `DATABASE_URL` (reference the Postgres service's variable) and `APP_URL`.
4. Deploy, then add the custom domain `staff.jscapesgls.com` (Railway shows the DNS record to add; leave the root jscapesgls.com records alone).
5. **Create the first admin** (there is no sign-up). From your machine, with `DATABASE_URL` set to the database's
   *public* connection URL (and `DATABASE_SSL=true` if needed), plus `APP_URL`:
   `npm run create-admin -- you@yourcompany.com "Your Name"`. Open the link it prints to set your password.
   Do not commit that URL.
6. Then add everyone else in **Settings > Users** and send each person their link.
7. **Persistent file storage:** in the Railway app service, add a **Volume** mounted at `/data`, then set
   `FILES_DIR=/data/uploads`. Railway's normal filesystem is wiped on every deploy, so uploads only survive on a volume.
   Run the app as a single instance (a volume attaches to one service). Back the volume up from Railway's volume settings.

### Google sign-in (optional)

In Google Cloud Console, create an OAuth client (type: Web application) and add the authorised redirect URI
`https://staff.jscapesgls.com/auth/google/callback` (and `http://localhost:3000/auth/google/callback` for local use).
Put the client ID and secret in the Railway variables above. Google sign-in only works for people who were invited
using that same email address.

## Next sections (planned)

The ServiceM8 import for Job Images and SMS notifications wait on decisions (ServiceM8, SMS provider). The Settings section
switches have no blocker.

## Button styles

Three shared button classes live in `src/app/globals.css`: `btn-primary` (main action: solid green with a darker green outline and soft shadow), `btn-outline` (other actions: white with a dark outline and soft shadow) and `btn-sm` (small actions in lists). Use these rather than writing new colours inline.

### Checking several pieces of equipment at once

The Complete a Check form has a drop-down of equipment where any number of items can be ticked (up to 25, with Select all / Clear). One check record is saved for each item with the same answers, notes and photos (each check keeps its own copy of the photo files). The drop-down shows just the name and brand.

## Pop-up forms

Forms that open from a button (Complete a Check, Log new equipment, Report faulty equipment, Log spare part, the equipment edit pen and spare-part edit, Add an event, timesheet people, job image upload/edit/delete, Upload a new version) open as a pop-up in the middle of the screen with the page dimmed behind it, using `src/components/FormDialog.tsx` (`FormDialog` for button-opened forms, `PanelDialog` for ones the address asks for, such as `/equipment?panel=check`). It is the browser's modal `<dialog>`: Escape, the Close button or a click on the dimmed area closes it, and keyboard focus stays inside. Styles are `.app-dialog` in `globals.css`. Forms that are always on the page (for example Add document) are unchanged.

## Main dashboard boxes

Under the reminder banners the main dashboard has four boxes in a 2 x 2 grid: **Team of the Quarter** (migration 0037, tables `team_of_quarter` and `team_of_quarter_members`; admins tick the people in the team, add an optional team name, a reason and a feedback note for the current calendar quarter, or remove it; everyone sees it, and nobody else can change it), **Calendar** (the next six events from today, with the type label and symbol; links to the full calendar), **Team bulletin** (all posts, pinned first, scrolls inside the box; admins post, pin and delete here, and notification links to `/#bulletin` land on it) and **Notifications** (a "To do" list - hidden shifts and availability change requests for admins, your availability reminder, monthly van checks and the three monthly equipment checks, each with one link - then the open notifications, then those completed in the last 24 hours with a green tick). The to do items used to be banners across the top of the dashboard. The ServiceM8 placeholder tiles sit below.

## Navigation and Health and Safety layout

The menu item and page title formerly called "Team calendar" (`/calendar`) are now **Accidents and Reporting**; the page itself is unchanged (the dashboard's Calendar box still links to it). On Health and Safety, admins have an upload icon button at the top right that opens the Add a document form as a pop-up, and a "Show/Hide archived documents (n)" button that is always on display (`?archived=1`).

Health and Safety documents are grouped into **categories** (migration 0024, `health_safety_documents.category`, default "General"). Each category is a drop-down, closed until opened, showing its document count; the category just used stays open after saving. Admins type a category when uploading (existing ones are suggested; a new name creates a new category; the same name in a different case reuses the existing spelling) and can move a document with "Change category". The "Upload a new version" button was removed from the page (the `addVersion` server action is still in `actions.ts`).

Category list (migration 0025, `health_safety_categories`): a category can exist with no documents. It starts with General, Health and Safety, Weeding and Properties. Admins use "Add category" (top right), pick a category from a drop-down (or type a new one) when uploading or when using "Change category" on a document, and can remove a category while it is empty. Staff only see categories that contain documents.

Accidents and Reporting (`/accidents`, migration 0026, table `accident_reports`): a "Report an accident" button opens a pop-up form (date and time in London time, where, person involved and whether staff / customer / public / other, what happened, whether anyone was injured with injury and first aid details and an emergency services tick, witnesses). Anyone signed in can report; every rule is re-checked on the server, and a date in the future is refused. Active admins (other than the reporter) get an in-app notification. Admins see every report and mark each as reviewed (optional note), which clears the notifications; staff see only the reports they made. Reports are never deleted from the portal. The week/month calendar moved out of the menu: it is still at `/calendar`, reached from the dashboard's Calendar box.

Dashboard Calendar box: now shows the current month as a grid (today outlined, events marked with their type symbol and a text label for screen readers), the four event type labels, and up to four coming-up events this month. The "Open calendar" button is gone; administrators keep an "Add or manage events" link to `/calendar`.

Policies and Handbooks: the Add a document form now opens as a pop-up from an upload icon button at the top right (admins, when file storage is set up), the same as Health and Safety. A problem with the form opens it again with the message inside.

The Settings link (admins only) no longer sits in the menu list: it is under the signed-in person's name at the bottom of the sidebar, and in the same place in the mobile menu.

Buttons: all three styles (`btn-primary`, `btn-outline`, `btn-sm`) are flat, softly rounded rectangles (8px corners) with a fine light-grey border, medium-weight text and a very light shadow; the primary is solid green. Icon buttons are rounded squares. Change them in one place: the BUTTONS block in `src/app/globals.css`.

Timesheets month view: the hours grid also shows the 4 weeks before and after the month (shaded, with the month name above the first day of each month). It opens scrolled to the first of the month, so earlier dates are a scroll to the left and later ones to the right. Hours entered in the shaded days are saved too (the server works out that range itself, `gridRange` in `src/lib/timesheets-shared.ts`). The "Month total" column and the PDF cover only the month. Week and custom views are unchanged.

Manager Dashboard (`/manager`, admins only, "not found" for staff; migration 0027, tables `manager_metric_days` and `integration_sync`): six figures with totals for This month, Last month, Last 30 days or This year, each compared with the period before (arrow plus text, never colour alone), a small weekly bar strip, and a week-by-week table. Reviews, calls, messages and emails are entered by hand with the "Enter figures" pop-up (one date at a time; an empty box is left as it was; a number replaces the day's existing one).

ServiceM8 (read only): set `SERVICEM8_API_KEY` in the Railway variables (an API key that can read job activities) and redeploy. The page then fills **Appointments booked** and **Visits completed** from `/jobactivity.json`, by the day of each activity's start: appointments are scheduled bookings (`activity_was_scheduled` = 1), visits are recorded time on a job (`activity_was_recorded` = 1); inactive records are ignored. It refreshes itself when the page is opened and the last attempt was over an hour ago, and there is an "Update from ServiceM8 now" button. The first update goes back a year, later ones 60 days. Without the key, those two figures are entered by hand like the others. These two definitions are a first reading of the ServiceM8 data and are easy to change in `src/lib/manager.ts`; this code has not been run against a live ServiceM8 account yet.

Health and Safety: each document card has an admin **Edit** button (pen icon) that opens a pop-up to change the document name and category (`updateDocument` in `actions.ts`; it replaces "Change category"). The PDF files and versions are not touched, and archived documents can be edited too. A blank name is refused on the server.

Migration 0028 removes "Health and Safety" and "Weeding" from the starter category list (list entries only; documents are never changed). A category that still has documents keeps showing until they are moved with Edit.

Manager Dashboard sources (migration 0029 adds `ghl` as a figure source): **Appointments booked** now comes from GoHighLevel when `GHL_API_TOKEN` (a Private Integration token with the calendars and calendar events read scopes) and `GHL_LOCATION_ID` (the sub-account's location ID) are set in the Railway variables. The portal lists every calendar in that location, reads each one's events a month at a time (GoHighLevel API v2, `Version: 2021-04-15`), skips cancelled and invalid ones and counts the rest on the London day they start. **Visits completed** (and appointments, if GoHighLevel is not connected) still come from ServiceM8 via `SERVICEM8_API_KEY`; anything not connected is entered by hand. The page refreshes each connected source about once an hour when it is opened, and "Update now" refreshes them straight away. The GoHighLevel code has not been run against a live account yet: the response shapes follow its published documentation.

Manager Dashboard, enquiries (migration 0030): "Messages received" became **Enquiries received** (old "messages" rows are kept but no longer shown). When `GHL_ENQUIRIES_TOKEN` is set (a GoHighLevel Private Integration token with the scopes `conversations/message.readonly` and `forms.readonly`; it can be the same value as `GHL_API_TOKEN` if that token has them) together with `GHL_LOCATION_ID`, each day's figure is the number of different people who got in touch that day: an inbound message or call (conversations export, every channel except email), an inbound email (export with channel Email) or a form submission (`/forms/submissions`). Messages are read newest first and reading stops once past the start date; the first update goes back 90 days, later ones 14. Without the token, enquiries are entered by hand. Not yet run against a live account; the form submissions call uses the `2021-07-28` Version header, which is the least certain part.

Dashboard Calendar box: previous (‹) and next (›) buttons step through months using `/?cal=YYYY-MM` (years 2000 to 2099 are accepted, anything else shows the current month), with a "This month" button when away from the current month. The grid, the event symbols and the coming-up list follow the month shown; the page stays at the Calendar box. Today is still outlined when it is in view.

Dashboard tile: the old "Job tickets" placeholder is now **Enquiries received this week** (Monday to today) with the month so far underneath, read from the same figures as the Manager Dashboard (`manager_metric_days`, metric `enquiries`). It shows a dash until something has been recorded this month. The other tile (visits scheduled this week) is still a placeholder.

Accident report form v2 (migration 0033; new reports are saved with `form_version` 2): every question is now required and checked on the server. New questions: who you are reporting for (a drop-down: on behalf of myself / someone else), then whether a customer or member of the public was involved (Yes / No), and whether any property or items were damaged (Yes / No, with a required explanation if Yes). "Was anyone injured?" lost its bracketed wording and has three options: Yes, someone was injured / No, it was a near miss / No, damage only. If someone was injured, the injury, the first aid given (write None if none) and whether emergency services were called (Yes / No) are all required; witnesses are required too (write None). Admins are still notified of every new report (the message now says who reported it and whether it was an injury, damage only or a near miss). Reports made before this change show only the answers they actually gave.

Accidents and reporting review (migration 0034, tables `accident_reviews` and `accident_review_signatures`): on each accident report an admin clicks **Review**, which opens the "Accidents and reporting review" pop-up: date and time of review (not in the future and not before the accident), reviewer name (filled in with the admin's name), recorded discussion, next steps, actions required (write None if there are none), the signature of those involved (a name and a drawn signature for each person, up to six) and the reviewer signature. Everything is required and checked on the server. Signatures are drawn with a finger, stylus or mouse (`src/components/SignaturePad.tsx`) and stored as small PNG images. Saving the review, its signatures, the report's reviewed mark and the clearing of the admins' notifications happen together. The whole review, with the signatures, is then shown on the report for everyone who can see it (admins see all reports, staff see their own). Reports marked reviewed with the old short note keep showing that note. The coloured label boxes beside each report's date were removed; the status and outcome are plain rows in the details instead. The old "Mark as reviewed" action no longer exists.

Notifications and completion (migration 0035, `notifications.needs_action`; `read_at` now means "completed at"): the "Mark as read" and "Mark all as read" buttons were removed from the Dashboard Notifications box and the bell. A notification gets a **green tick, with the word "Completed" beside it**, only when it is complete. Ones about something to do (`needs_action`: a fault reported, an accident report, an availability change request, an Employee of the Month vote) stay open until that thing is done (fault marked fixed, accident reviewed, request approved or declined, winner chosen), and are then shown ticked for 24 hours instead of being deleted. Any other notification (bulletin posts, new equipment, shifts, your own request's outcome) is completed when you open it (the View link or the bell link). The bell number counts only open notifications. Opening a task notification does not complete it. The server only ever completes the signed-in person's own notifications.

Equipment updates: in Complete a Check, the equipment list has a search box (name, brand or model; "Select shown" ticks everything the search shows, and ticks are kept while searching). Submitting a check with anything not ticked sends every other active admin a "Possible fault found in a check" notification (Report faulty equipment already notified admins). **Log spare part** is now a plain button that opens the form directly; the equipment is chosen inside it.

Segmented switches: every section tab (Shifts, Equipment Maintenance, Availability, Vans) and every view toggle (Week / Month / Custom range on Timesheets, Shifts, Availability and Calendar; Folders / List; the Manager Dashboard period) now sit together on a subtle light block with rounded corners, and the current one is solid green (it is marked with `aria-current="page"`, so it is also announced). Classes `.seg` and `.seg-item` in `src/app/globals.css`.

Van checks in the Records tab and on a vehicle's page are now boxes of equal height in a grid (three across on a wide screen). Each box shows the van (or the date, on a vehicle's own page), who checked it, the overall condition and a NEEDS ATTENTION tag in words; clicking it opens the full check (every answer, explanations and notes) as a pop-up.

The Van Compliance Records filter bar (Van, Month, Needs attention only, Filter, Clear) now has every box and button the same height (2.75rem) and lined up along the bottom edge.

Team of the Quarter (migration 0037) replaces Employee of the Month: one team per calendar quarter (UK time, Q1 January to March and so on), chosen only by administrators on the server. Staff voting, its tables (`employee_of_month_votes` is dropped, with the votes) and its admin notifications are gone. The old `employee_of_month` table is kept untouched as a record but nothing reads it now.

Stock (migration 0038, tables `stock_items` and `stock_orders`; menu item after Equipment Maintenance, visible to everyone signed in). Two tabs. **Stock list**: a searchable table of items (name, category, how many are in stock with its unit, last updated and by whom; a text label "Out of stock" at 0). Administrators only: **Add item** (name, optional category and unit, the starting quantity, notes), **Update quantity** and **Edit** (which includes Remove item; requests already made keep the item's name) pop-ups on each row. Everyone: **Request** on each row, or the **Request an order** button at the top, opens a pop-up (an item from the list or "Something not on the list", how many, a note). **Orders**: every request, open ones first, with a status in words and a symbol (Requested, Ordered, Received, Cancelled). A new request sends every other active admin an in-app notification that stays open until the request is dealt with. Administrators can Mark ordered, Mark received (for a listed item this adds the quantity to its stock) or Cancel; the person who asked is notified when it is ordered or received, and can cancel their own request while it is still only Requested. All of this is enforced on the server (staff cannot add, change or remove items or move a request on). Low-stock alerts and a log of stock used are not built.

Deleting an accident report: administrators only, a **Delete** button on each report opens a confirmation pop-up ("Yes, delete this report"); it permanently removes the report, its review and signatures and any notifications about it (it cannot be undone, and is meant for test entries and mistakes). Checked on the server. Staff cannot delete anything.

Pop-up forms (`FormDialog`) now start empty each time they are opened after a successful save: the form inside is re-created when the page closes the pop-up, so the answers just submitted (for example a van check) are not still there to be sent again by mistake.

Error page (`src/app/(portal)/error.tsx`): if something fails while a page is in use (most often because the portal was updated while the page was open, so the old page sends a request the new version does not recognise), the person sees "Something went wrong" with Reload the page and Try again buttons and a reference, instead of a blank or broken page.

Van check photos (migration 0039, table `van_check_images`): the Submit a check form has an "Add photos if applicable" box (up to 5 JPEG, PNG or WebP, same checks and storage as equipment check photos: each file is decoded to make sure it is a real picture, saved with a thumbnail under `FILES_DIR`, and nothing is saved unless the whole check and every photo are fine). Photos need file storage (`FILES_DIR`) to be set up. They show as thumbnails inside the check's pop-up (click for full size) and the box says how many photos it has. Photos are served only to signed-in administrators, the same people who can see van check records.

Availability prompts and month view (migration 0040, table `availability_prompts`):
- **Default view is Month** on My availability and Team availability (Week is one click away).
- **Multi-select input:** on My availability (month view) every day still open to be filled in has a tick box (the whole day is the target). Tick any number of days, or use Select days: All open days, Weekdays, Weekends, Clear selection, then **Mark selected Available** or **Mark selected Not available** to save them all at once. Saved days are locked exactly as with the Submit availability tab (change them through Change requests). The server re-checks every day (today up to a year ahead, your own days only, never overwriting a locked day). Selecting days does not send the administrators a notification each time; the whole-month Submit still does.
- **Prompts for people who have not entered next month's availability** (every active person with fewer than all days of next month entered): an in-app notification (a "to do" that gets a green tick once every day of that month is entered) and, if email is set up, an email. Sent once per person per month per stage, only the current stage: from the 1st ("Please enter ... by the 15th"), from the 10th ("Reminder"), from the 16th ("overdue"). They are created when anyone opens a portal page (at most every 10 minutes), because the app has no timer.
- **Email** needs two Railway variables: `RESEND_API_KEY` (from resend.com, with your sending domain verified) and `MAIL_FROM` (for example `Jscapes <noreply@jscapesgls.com>`). Without them only the in-app notifications are sent. Email sending is built from Resend's documentation and has not been run against a real account. Set `APP_URL` so the link in the email is right.
- **Optional scheduler:** to send the prompts and the van date reminders on time even when nobody has the portal open, set a `CRON_SECRET` variable and have a scheduler (for example a Railway cron job) call `GET /api/cron/availability-reminders` with the header `Authorization: Bearer <CRON_SECRET>`. Without `CRON_SECRET` that address returns "Not found".

Team availability (admins): a **Select operator** drop-down (All operators, or one person) with a Show button filters the grid to that person; Previous / Today / Next and Week / Month keep the choice. The "who has not entered next month" box above always covers the whole team. The month view is the default (no `view` in the address means month).

Shifts: My shifts and All shifts (admins) now open on the month calendar by default (Week is one click away). The Planner stays one week at a time.

All shifts (admins) also has the **Select operator** drop-down (All operators, or one person; Show button), kept when moving between periods and between Week and Month.

PA6 Weed Spraying Logbook (migration 0041, table `spray_logs`; menu item "PA6 Weed Spraying" after Stock, visible to everyone signed in). The first version records each spraying job: date and start time, operator (always the signed-in person, taken from the session, never from the form), optional PA6 certificate number, site, weeds or reason, product with optional MAPP number, dose rate, amount of product used (ml, L, g or kg), optional water volume, area treated in m², equipment, wind (Calm, Light, Moderate, Strong, each with a plain-words description), optional temperature, and Yes/No questions for dry conditions, near water or a drain, correct PPE worn and warning signs put up. **Log a spraying** (top right) opens the pop-up form. The server requires an explanation in Notes when the wind was strong, it was not dry, spraying was near water or PPE was not worn, and rejects future dates. Records show as boxes, newest first (latest 200), each opening the full record; a box with one of those four warnings carries a "CHECK NOTES" label as well as an amber border. Filter by month and operator. Administrators only: **Download as spreadsheet (CSV)** (respects the filters; the route returns 404 to everyone else) and **Delete this record** with a note that pesticide records must be kept, so use it only for tests or mistakes. Records cannot be edited. This is a first version built without the original field list, so the fields are assumptions to confirm. The lawn-cutting calculator is not built.

Area spraying calculator (`/weed-spraying/calculator`, the "Area calculator" tab next to "Logbook"; visible to everyone signed in; no new migration). Step 1: type a postcode (and optionally a house number) and press Show on map. Google finds the property and shows it as a satellite picture at close zoom, with the address Google matched shown in words so staff can check it is the right place. Staff then press **Outline an area to spray** and tap each corner of the garden; **Outline an area to leave out** takes away a house, pond or bed. Corners can be undone, finished outlines can be dragged to adjust, and each outline is listed with its area in text ("+ To spray" / "− Leave out") and a Remove button. Areas are measured in the browser with Google's geometry library (the old Drawing library is not used because Google has retired it, so outlining is built in). Step 2 shows the net area in m² and hectares, or the user can type an area instead (this also works when no map key is set). Step 3: enter the spray volume (litres of spray per hectare) and the dose rate (ml of product per litre of water, or litres of product per hectare), plus an optional tank size. It shows product needed, water needed, tanks needed and the product for one full tank. Nothing is pre-filled: those figures come from the product label or method statement. **Start a logbook record with these figures** opens the Log a spraying form with the site, area, product amount, water and dose rate filled in; they are checked again on the server like any other entry. Google cannot measure a garden automatically, so staff outline it by hand; the page says the result is an estimate from satellite pictures that may be out of date.

Setup for the map (Railway variable, never in the code): `GOOGLE_MAPS_API_KEY`. In Google Cloud, turn on **Maps JavaScript API** and **Geocoding API** for the project (billing must be on; Google gives a monthly free allowance), create an API key, and under "Application restrictions" choose **Websites** and allow only `https://staff.jscapesgls.com/*`; under "API restrictions" limit it to those two APIs. A Maps key is visible to the browser by design, so these restrictions are what protect it. If the variable is missing the page says so and the typed-area calculator still works.

"Portal updated" notice (no migration). Two pages that "glitched until refreshed" (a van check pop-up and Add stock item) matched a page left open while the portal was deployed: the open page then talks to a server that has changed. `src/components/UpdateNotice.tsx` (in the signed-in layout) asks `/api/version` (returns the running version, from Railway's `RAILWAY_GIT_COMMIT_SHA` or `RAILWAY_DEPLOYMENT_ID`) when the tab comes back into view and every 5 minutes; if it differs from the version the page loaded with, a bar at the bottom says "The portal has been updated. Reload this page to avoid problems when saving." with a Reload now button. Locally, with no Railway variables, the version is "dev" and the notice never shows.

Stock categories (migration 0042; changes the Stock page). Items now belong to one of four categories, each with its own tab with a count: **Disposables**, **Raw Materials**, **PPE**, **Equipment consumables**. An **All** tab (the default) shows every item grouped by category, and **Orders** stays as before. Search works within the tab you are on. **Add item** now has a required Category drop-down (pre-selected on a category tab), and after adding, editing, changing the quantity or removing, the page returns to that item's category tab. The order-request form groups its item list by category. The category is enforced on the server (an item cannot be saved without one of the four). Existing items whose old free-text category already matched one of the four (any capitals, singular or plural) were tidied by the migration; any other existing item is left alone and appears under an **Other** tab, which only shows while there are such items, until an administrator opens Edit and picks a category (Edit keeps the old category selectable, so nothing breaks). The list of categories lives in `src/lib/stock-shared.ts` (`STOCK_CATEGORIES`).

Error page detail (`src/app/(portal)/error.tsx`). When a page fails, the page now checks `/api/version` against the version the page was loaded with (set by `UpdateNotice` as `window.__portalBuild`): if they differ it says plainly that the portal was updated and to reload. Otherwise it keeps the general wording. It also prints the technical detail in small print ("Details for support: ...", with the reference when there is one) and logs the error to the browser console, so a real fault can be told apart from a stale page and tracked down.

Stock order requests: searchable item list. The "Request an order" pop-up now has a "Search the stock list" box (matches name or category) above a scrolling list of radio buttons grouped as before with the category shown under each name, plus "Something not on the list" at the end (which asks for the name). The chosen item is sent from a hidden field, so it is still sent if a later search hides it. An item requested with its own Request button is listed first and pre-selected. The server checks the choice again as before.

Stock report (migration 0043, table `stock_counts`; **Generate report** button on the Stock page, administrators only; page `/stock/report`, downloads `/stock/report/csv`, which return 404 to anyone else). Pick a year and a category (or all) and Show report. For each category it shows orders raised per quarter and, for each item, per quarter: units used, number of orders and quantity asked for, quantity received, and the change in use on the previous quarter (with ▲/▼ symbols and words). A "Not on the list (or since removed)" section covers requests that were not for a listed item. Two CSV downloads follow the same filters: **the report** (one row per item per quarter) and **every order request** for the year. Quarters are calendar quarters in UK time.

How usage is worked out: used = the count before the quarter + what was received between the two counts - the latest count in the quarter. Stock counts are recorded automatically whenever an administrator adds an item (its starting quantity) or uses **Update quantity**, each with the date and who did it, so the quarterly stock take is just Update quantity on each item. Stock quantities were not logged before this, so each existing item got one "baseline" count (its quantity as last updated) and usage shows from the second count onwards; a quarter with no stock take shows "not known" rather than a guess. Category totals only add up orders raised, because items are counted in different units (litres, bags) that cannot be added together; quantities and usage are shown per item. Items that have been removed drop out of the per-item tables (their requests appear under "Not on the list (or since removed)").

Lawn Calculator (`/lawn-calculator`; menu item "Lawn Calculator", administrators only, enforced on the server; no migration). The same Google satellite map as the weed spraying Area calculator (postcode search, outline the lawn, outline areas to leave out, or type the area), then **Price per square metre (£)**. It shows the total (area x price, rounded to the penny) with the area, rate and matched address in words. Nothing is saved. The map code was moved out into a shared component (`weed-spraying/calculator/AreaMap.tsx`) used by both calculators, and uses the same `GOOGLE_MAPS_API_KEY`. VAT, minimum charges and number of visits are not included.

SOP & Training (migration 0044, table `training_items`; menu item "SOP & Training" after Policies and Handbooks, visible to everyone signed in). Three tabs: **GHL**, **ServiceM8** and **Portal**, each with a count, and each split into Videos and Documents. Everyone can watch and read; only administrators add, change and delete (all enforced on the server). **Add video or document** (admins, top right) takes a section, a title, an optional description and one of: a **video file** (MP4 best, also WebM or MOV, up to 100 MB; plays on its own page `/training/watch/<id>` with skipping supported because the file route sends it in parts), a **video link** (https only: YouTube, Loom, Vimeo and similar, opens in a new tab; use this for videos bigger than 100 MB), or a **document** (PDF, Word, PowerPoint or Excel, up to 50 MB; PDFs open in the browser, the others download). The server checks the size, the extension and that the file's first bytes really are that type. Files are stored on the Railway Volume (`FILES_DIR`, same as other uploads; without it only video links can be added and the pop-up says so) and are only sent to signed-in people, never from a public folder. Admins also get Edit (title, description, which section) and Delete (with confirmation; the stored file is deleted too) on each item. `.mov` files play in Safari but often not in Chrome, so MP4 is recommended. Not built: staff acknowledgement or "watched" tracking, folders inside a tab, notifications when something new is added.

Fix for the recurring "Something went wrong" after saving a form (stock, vans and others). Cause, found from the error detail the new error page shows ("undefined is not an object (evaluating 'c.error')"): when a form's action finishes with a redirect, `useFormState` briefly hands the form `undefined` instead of its `{ error }` object, and the forms read `state.error` straight away, which threw before the page finished redirecting. It depended on timing, which is why it came and went and a reload fixed it. Every form that uses `useFormState` now reads `state?.error` / `state?.link`. Keep this in mind for new forms: never read the state's properties without `?.`.

Stock order requests, simplified: the "Request an order" pop-up no longer has a searchable list. It is a single box, "What is needed", then How many and an optional note. The Request button on a stock row opens the same pop-up with that item's name already typed in. If the typed name matches an item on the stock list (ignoring capitals and spaces at the ends), the request is linked to that item, so Mark received adds the quantity to its stock; anything else is a request for something not on the list. This replaces the search-list version described above.

Stock report update: stock levels per quarter, and a branded PDF instead of CSV. Each item now shows, for every quarter, **Stock** (how many in stock) alongside orders, received and used. A quarter still in progress shows the stock now ("as at today"), so an item with 10 in stock today shows 10 for Q4 2026. A finished quarter shows the latest stock take by its end ("counted dd/mm/yyyy"), or the last earlier count carried forward ("last counted ..."), with "up"/"down" against the previous quarter; a quarter before any count says "no count yet" and a future quarter "Not started yet". Doing a stock take at the end of March (Update quantity on each item) therefore sets Q1's stock level. Used is still only worked out between stock takes. The page and the PDF share one function (`quarterLines` in `src/lib/stock-report.ts`), so they always say the same thing. **Download the report (PDF)** (`/stock/report/pdf`, administrators only, 404 for anyone else) follows the timesheet PDF's style: A4 landscape, logo, brand colours, generated by/at, page numbers, a "How to read this report" note, a table per category (item by quarter), requests for things not on the list, and a list of every order request in the year. The two CSV downloads were removed.

