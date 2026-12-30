import type { FastifyInstance } from "fastify";
import { can } from "karobar-core/shared";
import { AppError, audit, createItem, type Db, idParam, notFound, updateItem } from "karobar-core/server";
import { z } from "zod";
import type { Table } from "./shared.ts";

/** Tables, the service charge, and what a dish needs beyond a core item. */
export function setupRoutes(app: FastifyInstance, sql: Db): void {
  app.get("/api/tables", { config: { permission: "orders.read" } }, async (req) => {
    const { all } = z.object({ all: z.literal("1").optional() }).parse(req.query);
    return sql<Table[]>`select t.id, t.name, t.area, t.seats, t.active, o.id as order_id
      from dining_tables t left join orders o on o.table_id = t.id and o.closed_at is null
      where t.branch_id = ${req.me.branchId} ${all ? sql`` : sql`and t.active`}
      order by t.area, length(t.name), t.name`;
  });

  const table = z.object({ name: z.string().trim().min(1).max(40), area: z.string().trim().max(40), seats: z.int().min(1).max(100) });
  app.post("/api/tables", { config: { permission: "settings.write" } }, async (req, reply) => {
    const body = table.parse(req.body);
    const created = await sql.begin(async (tx) => {
      const [row] = await tx<{ id: string }[]>`insert into dining_tables ${tx({ ...body, branchId: req.me.branchId })} returning id`;
      await audit(tx, req.me.id, "table.create", row!.id, body);
      return row;
    });
    return reply.code(201).send(created);
  });
  app.patch("/api/tables/:id", { config: { permission: "settings.write" } }, async (req) => {
    const { id } = idParam.parse(req.params);
    const body = table.extend({ active: z.boolean() }).partial().refine((b) => Object.keys(b).length > 0, "Nothing to change").parse(req.body);
    return sql.begin(async (tx) => {
      const [row] = await tx<{ id: string }[]>`select id from dining_tables where id = ${id} and branch_id = ${req.me.branchId} for update`;
      if (!row) throw notFound("Table");
      const [busy] = await tx`select 1 from orders where table_id = ${id} and closed_at is null`;
      if (busy && body.active === false) throw new AppError(409, "table_in_use", "This table has an open order");
      await tx`update dining_tables set ${tx(body)} where id = ${id}`;
      await audit(tx, req.me.id, "table.update", id, body);
      return row;
    });
  });

  app.get("/api/restaurant", { config: { permission: "orders.read" } }, async () =>
    (await sql<{ serviceRate: number }[]>`select service_rate from restaurant_settings`)[0]);
  app.put("/api/restaurant", { config: { permission: "settings.write" } }, async (req) => {
    const body = z.object({ serviceRate: z.int().min(0).max(100_000) }).parse(req.body);
    await sql.begin(async (tx) => {
      await tx`update restaurant_settings set ${tx(body)}`;
      await audit(tx, req.me.id, "restaurant.update", null, body);
    });
    return body;
  });

  // ---- Dishes: a core item, plus whether the kitchen makes it

  app.get("/api/dishes", { config: { permission: "items.write" } }, async () =>
    sql<{ itemId: string; kitchen: boolean }[]>`select item_id, kitchen from dishes`);
  const kitchen = z.object({ kitchen: z.boolean() });
  app.post("/api/dishes", { config: { permission: "items.write" } }, async (req, reply) => {
    const dish = kitchen.parse(req.body);
    const item = await sql.begin(async (tx) => {
      const created = await createItem(tx, req.me, req.body);
      await tx`insert into dishes ${tx({ ...dish, itemId: created.id })}`;
      return created;
    });
    return reply.code(201).send(item);
  });
  app.patch("/api/dishes/:id", { config: { permission: "items.write" } }, async (req) => {
    const { id } = idParam.parse(req.params);
    const dish = kitchen.partial().parse(req.body);
    return sql.begin(async (tx) => {
      const item = await updateItem(tx, req.me, id, req.body);
      if (dish.kitchen !== undefined) await tx`insert into dishes ${tx({ ...dish, itemId: id })} on conflict (item_id) do update set kitchen = ${dish.kitchen}`;
      return can(req.me, "items.cost") ? item : { ...item, cost: undefined };
    });
  });
}
