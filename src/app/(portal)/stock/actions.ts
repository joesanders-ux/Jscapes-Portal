"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { STOCK_CATEGORIES, fmtQty, isCategory, parseQty } from "@/lib/stock-shared";

export type StockState = { error?: string };

const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);
const done = (what: string, tab = "all") => {
  revalidatePath("/stock");
  redirect(`/stock?tab=${tab}&done=${what}`);
};
/** The tab that shows an item's category, so a save lands back where the person was working. */
const tabFor = (category: string | undefined) => STOCK_CATEGORIES.find((c) => c.label === category)?.key ?? (category ? "other" : "all");
const isDuplicate = (e: unknown) => (e as { code?: string }).code === "23505";

// Everyone signed in can see the list and ask for an order. Adding, changing and removing items, and working through
// the requests, are administrators only. Every action re-checks that on the server.

/** Admin: add an item to the list (id undefined) or change one. */
export async function saveItem(id: string | undefined, _prev: StockState, fd: FormData): Promise<StockState> {
  const admin = await requireAdmin();
  if (id !== undefined && !uuid(id)) return { error: "That item no longer exists." };
  const name = text(fd, "name", 100);
  const category = text(fd, "category", 60);
  const unit = text(fd, "unit", 30);
  const notes = text(fd, "notes", 300);
  if (!name) return { error: "Enter the item's name." };
  // One of the four categories. When changing an item that still has an older free-text category, that same value may stay.
  let categoryOk = isCategory(category);
  if (!categoryOk && id !== undefined && category !== "") {
    const cur = await db().query<{ category: string }>("SELECT category FROM stock_items WHERE id = $1", [id]);
    categoryOk = cur.rows[0]?.category === category;
  }
  if (!categoryOk) return { error: "Choose a category." };
  const qty = parseQty(fd.get("quantity"), { min: 0 });
  if (id === undefined && qty === null) return { error: "Enter how many are in stock now (0 or more, up to 2 decimal places)." };
  try {
    if (id === undefined) {
      // The starting quantity is the item's first stock count, so reports can work from it.
      await db().query(
        `WITH i AS (INSERT INTO stock_items (name, category, unit, quantity, notes, updated_by) VALUES ($1, $2, $3, $4::numeric, $5, $6::uuid) RETURNING id, quantity)
         INSERT INTO stock_counts (item_id, quantity, kind, counted_by) SELECT id, quantity, 'initial', $6::uuid FROM i`,
        [name, category, unit, qty, notes, admin.id]
      );
    } else {
      const r = await db().query("UPDATE stock_items SET name = $2, category = $3, unit = $4, notes = $5, updated_by = $6, updated_at = now() WHERE id = $1", [id, name, category, unit, notes, admin.id]);
      if (r.rowCount === 0) return { error: "That item no longer exists." };
    }
  } catch (e) {
    if (isDuplicate(e)) return { error: "There is already an item with that name." };
    throw e;
  }
  // Back to the tab for the item's category, so it can be seen straight away.
  done(id === undefined ? "added" : "saved", tabFor(category));
  return {};
}

/** Admin: set how many are in stock now. */
export async function setQuantity(id: string, _prev: StockState, fd: FormData): Promise<StockState> {
  const admin = await requireAdmin();
  if (!uuid(id)) return { error: "That item no longer exists." };
  const qty = parseQty(fd.get("quantity"), { min: 0 });
  if (qty === null) return { error: "Enter how many are in stock now (0 or more, up to 2 decimal places)." };
  // Setting the quantity is a stock count: it is recorded with the date so the Stock report can show usage between counts.
  const r = await db().query<{ category: string }>(
    `WITH u AS (UPDATE stock_items SET quantity = $2::numeric, updated_by = $3::uuid, updated_at = now() WHERE id = $1::uuid RETURNING id, quantity, category)
     INSERT INTO stock_counts (item_id, quantity, kind, counted_by) SELECT id, quantity, 'count', $3::uuid FROM u RETURNING (SELECT category FROM u) AS category`,
    [id, qty, admin.id]
  );
  if (r.rowCount === 0) return { error: "That item no longer exists." };
  done("quantity", tabFor(r.rows[0].category));
  return {};
}

/** Admin: take an item off the list. Requests already made for it keep its name. */
export async function removeItem(id: string) {
  await requireAdmin();
  if (!uuid(id)) return;
  const r = await db().query<{ category: string }>("DELETE FROM stock_items WHERE id = $1 RETURNING category", [id]);
  done("removed", tabFor(r.rows[0]?.category));
}

/**
 * Anyone signed in: ask for an order by typing what is needed. If the name matches an item on the stock list (the Request
 * button on a row fills in that item's name, and typing the same name works too), the request is linked to it, so marking it
 * received adds the quantity to that item's stock. Admins are notified.
 */
export async function requestOrder(_prev: StockState, fd: FormData): Promise<StockState> {
  const user = await requireUser();
  const name = text(fd, "item_name", 100);
  const qty = parseQty(fd.get("quantity"), { min: 0.01 });
  const note = text(fd, "note", 300);
  if (!name) return { error: "Enter what is needed." };
  if (qty === null) return { error: "Enter how many are needed (more than 0, up to 2 decimal places)." };

  // Linked to a listed item when the typed name is that item's name (the Request button on a row fills it in).
  const match = await db().query<{ id: string; name: string }>(
    "SELECT id, name FROM stock_items WHERE lower(btrim(name)) = lower(btrim($1::text)) LIMIT 1", [name]
  );
  const itemRef = match.rows[0]?.id ?? null;
  const itemName = match.rows[0]?.name ?? name;

  // One statement: the request and the admins' notification are saved together.
  await db().query(
    `WITH o AS (
       INSERT INTO stock_orders (item_id, item_name, quantity, note, requested_by) VALUES ($1::uuid, $2::text, $3::numeric, $4::text, $5::uuid) RETURNING id
     )
     INSERT INTO notifications (user_id, message, link, ref_id, needs_action)
     SELECT a.id, left($6::text || ' asked for ' || $7::text || ' x ' || $2::text, 200), '/stock?tab=orders', o.id, true
       FROM o, users a WHERE a.active AND a.role = 'admin' AND a.id <> $5::uuid`,
    [itemRef, itemName, qty, note, user.id, user.name, fmtQty(qty)]
  );
  done("requested", "orders");
  return {};
}

/**
 * Admin: move a request on (Ordered, Received) or cancel it. Received adds the quantity to the item's stock when the
 * request was for a listed item. The admins' notification is completed, and the person who asked is told.
 */
export async function setOrderStatus(id: string, status: string) {
  const admin = await requireAdmin();
  if (!uuid(id) || !["ordered", "received", "cancelled"].includes(status)) return;
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query<{ status: string; item_id: string | null; item_name: string; quantity: string; requested_by: string | null }>(
      "SELECT status, item_id, item_name, quantity, requested_by FROM stock_orders WHERE id = $1 FOR UPDATE", [id]
    );
    const o = cur.rows[0];
    // Only forward: requested -> ordered -> received, or cancelled while it has not arrived.
    const allowed: Record<string, string[]> = { requested: ["ordered", "received", "cancelled"], ordered: ["received", "cancelled"] };
    if (!o || !allowed[o.status]?.includes(status)) {
      await client.query("ROLLBACK");
      return done("stale", "orders");
    }
    await client.query("UPDATE stock_orders SET status = $2, status_by = $3, status_at = now() WHERE id = $1", [id, status, admin.id]);
    if (status === "received" && o.item_id) {
      await client.query("UPDATE stock_items SET quantity = quantity + $2, updated_by = $3, updated_at = now() WHERE id = $1", [o.item_id, o.quantity, admin.id]);
    }
    await client.query("UPDATE notifications SET read_at = now() WHERE ref_id = $1 AND read_at IS NULL", [id]);
    if (o.requested_by && o.requested_by !== admin.id && status !== "cancelled") {
      await client.query(
        "INSERT INTO notifications (user_id, message, link) VALUES ($1, $2, '/stock?tab=orders')",
        [o.requested_by, `Your request for ${fmtQty(Number(o.quantity))} x ${o.item_name} is now marked ${status}.`.slice(0, 200)]
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  revalidatePath("/", "layout");
  done("order", "orders");
}

/** Whoever asked can cancel their own request while it is still only Requested. */
export async function cancelOwnOrder(id: string) {
  const user = await requireUser();
  if (!uuid(id)) return;
  await db().query(
    `WITH c AS (UPDATE stock_orders SET status = 'cancelled', status_by = $2, status_at = now()
                 WHERE id = $1 AND status = 'requested' AND requested_by = $2 RETURNING id)
     UPDATE notifications SET read_at = now() WHERE ref_id IN (SELECT id FROM c) AND read_at IS NULL`,
    [id, user.id]
  );
  revalidatePath("/", "layout");
  done("order", "orders");
}
