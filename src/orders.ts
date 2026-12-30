import type { FastifyInstance } from "fastify";
import { formatDecimal, MAX_QTY, type Me, QTY } from "karobar-core/shared";
import { alreadySaved, AppError, audit, billInput, charge, type Db, getSettings, idParam, MAX_MONEY, money, notFound, type Tx } from "karobar-core/server";
import { z } from "zod";
import { billLines, type Order, type OrderLine, type OrderSummary, orderKinds, stillDue, type Ticket } from "./shared.ts";

const lineColumns = (sql: Db | Tx) => sql`l.id, l.item_id, l.name, l.unit, l.qty, l.price, l.tax_rate, l.note, l.kitchen,
  l.added_at, l.ready_at, l.served_at, l.cancelled_at, l.sale_id`;
const summary = (sql: Db | Tx) => sql`o.id, o.number, o.kind, o.table_id, t.name as table_name, o.guests, o.name, o.phone, o.address,
  o.delivery_fee, o.note, o.opened_at, o.closed_at, f.name as opened_by,
  (select count(*) from order_lines l where l.order_id = o.id and l.kitchen and l.ready_at is not null and l.served_at is null and l.cancelled_at is null)::int as ready,
  (select count(*) from order_lines l where l.order_id = o.id and l.kitchen and l.ready_at is null and l.cancelled_at is null)::int as cooking
  from orders o join staff f on f.id = o.opened_by left join dining_tables t on t.id = o.table_id`;

/** Adds the dishes to some orders, and what each still owes. */
async function withLines(sql: Db | Tx, orders: Omit<OrderSummary, "due">[]): Promise<Order[]> {
  const lines = await sql<(OrderLine & { orderId: string })[]>`select ${lineColumns(sql)}, l.order_id from order_lines l
    where l.order_id = any(${orders.map((o) => o.id)}::uuid[]) order by l.position`;
  const [{ serviceRate } = { serviceRate: 0 }] = await sql<{ serviceRate: number }[]>`select service_rate from restaurant_settings`;
  const { pricesIncludeTax } = await getSettings(sql);
  return orders.map((summary) => {
    const order = { ...summary, serviceRate, lines: lines.filter((l) => l.orderId === summary.id) };
    return { ...order, due: stillDue(order, pricesIncludeTax) };
  });
}
async function getOrder(sql: Db | Tx, me: Me, id: string): Promise<Order> {
  const [order] = await sql<Omit<OrderSummary, "due">[]>`select ${summary(sql)} where o.id = ${id} and o.branch_id = ${me.branchId}`;
  if (!order) throw notFound("Order");
  return (await withLines(sql, [order]))[0]!;
}

/** Holds an order still, so it can't be paid, changed and cancelled at the same moment. */
async function lockOrder(tx: Tx, me: Me, id: string): Promise<{ closed: boolean }> {
  const [order] = await tx<{ closed: boolean }[]>`
    select closed_at is not null as closed from orders where id = ${id} and branch_id = ${me.branchId} for update`;
  if (!order) throw notFound("Order");
  return order;
}
const stillOpen = (order: { closed: boolean }) => {
  if (order.closed) throw new AppError(409, "order_closed", "This order is already closed");
};
/** Closes an order once nothing on it is left to pay. */
const closeIfSettled = (tx: Tx, id: string) => tx`update orders set closed_at = now() where id = ${id} and closed_at is null
  and not exists (select from order_lines where order_id = ${id} and sale_id is null and cancelled_at is null)`;

const text = (max: number) => z.string().trim().max(max);
const newLine = z.object({ id: z.uuid(), itemId: z.uuid(), qty: z.int().min(1).max(MAX_QTY), note: text(200).default("") });
const newLines = z.array(newLine).min(1).max(100);

/** Adds dishes at today's price and sends them to the kitchen. Dishes already added by an earlier try are skipped. */
async function addLines(tx: Tx, me: Me, orderId: string, lines: z.infer<typeof newLines>) {
  const saved = new Map((await tx<{ id: string; orderId: string; itemId: string; qty: number; note: string }[]>`
    select id, order_id, item_id, qty, note from order_lines where id = any(${lines.map((l) => l.id)}::uuid[])`).map((l) => [l.id, l]));
  const fresh = lines.filter((l) => {
    const was = saved.get(l.id);
    if (was && (was.orderId !== orderId || was.itemId !== l.itemId || was.qty !== l.qty || was.note !== l.note)) throw alreadySaved();
    return !was;
  });
  if (fresh.length === 0) return;
  const items = new Map((await tx<{ id: string; name: string; unit: string; price: number; taxRate: number; kitchen: boolean }[]>`
    select i.id, i.name, i.unit, i.price, i.tax_rate, coalesce(d.kitchen, true) as kitchen
    from items i left join dishes d on d.item_id = i.id
    where i.id = any(${fresh.map((l) => l.itemId)}::uuid[]) and i.active`).map((i) => [i.id, i]));
  await tx`insert into order_lines ${tx(fresh.map((l) => {
    const item = items.get(l.itemId);
    if (!item) throw new AppError(409, "item_gone", "A dish on this order is no longer sold");
    if (item.price > 0 && l.qty > (MAX_MONEY / item.price) * QTY) throw new AppError(422, "bad_amount", "This bill is too large. Check the quantities.");
    return { id: l.id, orderId, itemId: l.itemId, qty: l.qty, note: l.note, name: item.name, unit: item.unit, price: item.price, taxRate: item.taxRate, kitchen: item.kitchen, addedBy: me.id };
  }))}`;
}

export function orderRoutes(app: FastifyInstance, sql: Db): void {
  /** Everything unpaid, and paid takeaways that are still being cooked or waiting to be handed over. */
  app.get("/api/orders", { config: { permission: "orders.read" } }, async (req) => {
    const orders = await sql<Omit<OrderSummary, "due">[]>`
      select * from (select ${summary(sql)} where o.branch_id = ${req.me.branchId}
        and (o.closed_at is null or o.closed_at > now() - interval '12 hours')) o
      where closed_at is null or ready > 0 or cooking > 0 order by opened_at`;
    return (await withLines(sql, orders)).map((order): OrderSummary => ({ ...order, lines: undefined }) as OrderSummary);
  });

  app.get("/api/orders/:id", { config: { permission: "orders.read" } }, async (req) => getOrder(sql, req.me, idParam.parse(req.params).id));

  const details = { guests: z.int().min(1).max(500), name: text(120), phone: text(40), address: text(300), deliveryFee: money, note: text(300) };
  app.post("/api/orders", { config: { permission: "orders.write" } }, async (req, reply) => {
    const { lines, ...body } = z.object({
      id: z.uuid(), kind: z.enum(orderKinds), tableId: z.uuid().nullable().default(null), lines: newLines,
      guests: details.guests.default(1), name: details.name.default(""), phone: details.phone.default(""),
      address: details.address.default(""), deliveryFee: money.default(0), note: details.note.default(""),
    }).refine((b) => (b.kind === "dine_in") === (b.tableId !== null), "Choose a table")
      .refine((b) => b.kind !== "delivery" || b.address !== "", "A delivery needs an address").parse(req.body);
    const order = await sql.begin(async (tx) => {
      if (body.tableId) {
        const [table] = await tx`select 1 from dining_tables where id = ${body.tableId} and branch_id = ${req.me.branchId} and active for update`;
        if (!table) throw notFound("Table");
        const [busy] = await tx`select 1 from orders where table_id = ${body.tableId} and closed_at is null and id <> ${body.id}`;
        if (busy) throw new AppError(409, "table_in_use", "Someone else just opened this table. Go back and choose it again.");
      }
      const added = await tx`insert into orders ${tx({ ...body, branchId: req.me.branchId, openedBy: req.me.id })} on conflict (id) do nothing returning id`;
      if (added.length === 0) stillOpen(await lockOrder(tx, req.me, body.id));
      await addLines(tx, req.me, body.id, lines);
      return getOrder(tx, req.me, body.id);
    });
    return reply.code(201).send(order);
  });

  app.post("/api/orders/:id/lines", { config: { permission: "orders.write" } }, async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { lines } = z.object({ lines: newLines }).parse(req.body);
    const order = await sql.begin(async (tx) => {
      stillOpen(await lockOrder(tx, req.me, id));
      await addLines(tx, req.me, id, lines);
      return getOrder(tx, req.me, id);
    });
    return reply.code(201).send(order);
  });

  /** Changes the details, or moves the party to another free table. */
  app.patch("/api/orders/:id", { config: { permission: "orders.write" } }, async (req) => {
    const { id } = idParam.parse(req.params);
    const body = z.object({ ...details, tableId: z.uuid() }).partial()
      .refine((b) => Object.keys(b).length > 0, "Nothing to change").parse(req.body);
    return sql.begin(async (tx) => {
      stillOpen(await lockOrder(tx, req.me, id));
      const order = await getOrder(tx, req.me, id);
      if (order.kind === "delivery" && body.address === "") throw new AppError(422, "no_address", "A delivery needs an address");
      if (body.tableId) {
        if (order.kind !== "dine_in") throw new AppError(422, "no_table", "Only a dine-in order has a table");
        const [table] = await tx`select 1 from dining_tables where id = ${body.tableId} and branch_id = ${req.me.branchId} and active for update`;
        if (!table) throw notFound("Table");
        const [busy] = await tx`select 1 from orders where table_id = ${body.tableId} and closed_at is null and id <> ${id}`;
        if (busy) throw new AppError(409, "table_in_use", "That table already has an order");
      }
      if (body.deliveryFee !== undefined && body.deliveryFee !== order.deliveryFee) {
        await audit(tx, req.me.id, "order.fee", id, { order: `#${order.number}`, from: { deliveryFee: order.deliveryFee }, to: { deliveryFee: body.deliveryFee } });
      }
      await tx`update orders set ${tx(body)} where id = ${id}`;
      return getOrder(tx, req.me, id);
    });
  });

  /** Takes dishes off an order after the kitchen was told. Cancelling every dish closes the order. */
  app.post("/api/orders/:id/cancel", { config: { permission: "orders.cancel" } }, async (req) => {
    const { id } = idParam.parse(req.params);
    const body = z.object({ lineIds: z.array(z.uuid()).min(1).max(500), reason: text(200).min(1, "Give a reason") }).parse(req.body);
    return sql.begin(async (tx) => {
      stillOpen(await lockOrder(tx, req.me, id));
      const gone = await tx<{ name: string; qty: number; amount: number }[]>`update order_lines set cancelled_at = now()
        where order_id = ${id} and id = any(${body.lineIds}::uuid[]) and cancelled_at is null and sale_id is null
        returning name, qty, round(price * qty / 1000.0)::bigint as amount`;
      for (const { name, qty, amount } of gone) await audit(tx, req.me.id, "order.cancel", id, { name, dishes: formatDecimal(qty, 3), amount, reason: body.reason });
      await closeIfSettled(tx, id);
      return getOrder(tx, req.me, id);
    });
  });

  /** Bills some or all of an order. Paying for part of it is how a party splits the bill. */
  app.post("/api/orders/:id/pay", { config: { permission: "orders.pay" } }, async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { lineIds, ...bill } = z.object({ ...billInput, lineIds: z.array(z.uuid()).min(1).max(500) }).parse(req.body);
    const sale = await sql.begin(async (tx) => {
      await lockOrder(tx, req.me, id);
      const order = await getOrder(tx, req.me, id);
      // A line already on this very bill means the first try worked and its answer got lost.
      const unpaid = order.lines.filter((l) => !l.cancelledAt && (l.saleId === null || l.saleId === bill.id));
      const paying = unpaid.filter((l) => lineIds.includes(l.id));
      if (paying.length !== new Set(lineIds).size) throw new AppError(409, "order_changed", "This order has changed. Check it and try again.");
      const { sale: made } = await charge(tx, req.me, {
        ...bill, lines: billLines(order, paying, bill.id), settles: { order: id, lines: lineIds.toSorted() },
        note: order.tableName ? `${order.tableName}, #${order.number}` : `#${order.number} ${order.name}`.trim(),
      });
      await tx`update order_lines set sale_id = ${made.id} where order_id = ${id} and id = any(${lineIds}::uuid[]) and sale_id is null`;
      await closeIfSettled(tx, id);
      return made;
    });
    return reply.code(201).send(sale);
  });

  // ---- The kitchen

  /** Tickets with dishes still to cook, oldest first. A finished dish stays until its whole ticket is done. */
  app.get("/api/kitchen", { config: { permission: "kitchen.use" } }, async (req) => {
    const lines = await sql<(OrderLine & { orderId: string; number: number; kind: Ticket["kind"]; tableName: string | null; guest: string; orderNote: string })[]>`
      select ${lineColumns(sql)}, o.id as order_id, o.number, o.kind, t.name as table_name, o.name as guest, o.note as order_note
      from order_lines l join orders o on o.id = l.order_id left join dining_tables t on t.id = o.table_id
      where o.branch_id = ${req.me.branchId} and l.kitchen and l.cancelled_at is null and l.served_at is null
        and l.added_at > now() - interval '24 hours'
        and exists (select from order_lines x where x.order_id = o.id and x.kitchen and x.ready_at is null and x.cancelled_at is null)
      order by l.position`;
    const tickets = new Map<string, Ticket>();
    for (const { orderId, number, kind, tableName, guest, orderNote, ...line } of lines) {
      if (!tickets.has(orderId)) tickets.set(orderId, { id: orderId, number, kind, tableName, name: guest, note: orderNote, lines: [] });
      tickets.get(orderId)!.lines.push(line);
    }
    return [...tickets.values()];
  });

  const chosen = z.array(z.uuid()).min(1).max(500);
  app.post("/api/kitchen/ready", { config: { permission: "kitchen.use" } }, async (req) => {
    const { lineIds, ready } = z.object({ lineIds: chosen, ready: z.boolean() }).parse(req.body);
    const done = await sql`update order_lines l set ready_at = ${ready ? sql`coalesce(l.ready_at, now())` : null}
      from orders o where o.id = l.order_id and o.branch_id = ${req.me.branchId} and l.id = any(${lineIds}::uuid[])
        and l.kitchen and l.served_at is null and l.cancelled_at is null returning l.id`;
    return { changed: done.length };
  });

  /** Food that reached the table, the customer or the rider. */
  app.post("/api/orders/:id/serve", { config: { permission: "orders.write" } }, async (req) => {
    const { id } = idParam.parse(req.params);
    await sql`update order_lines l set served_at = now() from orders o
      where o.id = l.order_id and o.id = ${id} and o.branch_id = ${req.me.branchId}
        and l.kitchen and l.ready_at is not null and l.served_at is null and l.cancelled_at is null`;
    return getOrder(sql, req.me, id);
  });
}
