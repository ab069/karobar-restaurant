import { randomUUID } from "node:crypto";
import { checkAccess, openShop, type Call, type Shop } from "karobar-core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { product } from "../src/product.ts";
import type { Order } from "../src/shared.ts";

let shop: Shop;
let owner: Call, manager: Call, cashier: Call, waiter: Call, kitchen: Call;
let karahi: { id: string }, naan: { id: string }, water: { id: string };
beforeAll(async () => {
  shop = await openShop(product);
  [owner, manager, cashier, waiter, kitchen] = await Promise.all(["owner", "manager", "cashier", "waiter", "kitchen"].map((r) => shop.as(r))) as [Call, Call, Call, Call, Call];
  for (const who of [cashier, manager]) await who("POST", "/api/shift/open", { openingFloat: 0 });
  const dish = async (name: string, price: number, over: object = {}) => (await manager("POST", "/api/dishes", {
    name, price, barcode: null, unit: "pc", cost: 0, taxRate: 0, reorderLevel: 0, trackStock: false, kitchen: true, ...over })).body;
  karahi = await dish("Chicken karahi", 180_000);
  naan = await dish("Naan", 4_000);
  water = await dish("Water", 8_000, { kitchen: false, trackStock: true, stock: 10_000 });
});
afterAll(() => shop.close());

const table = async (name = randomUUID().slice(0, 8)) => (await owner("POST", "/api/tables", { name, area: "Hall", seats: 4 })).body.id as string;
const line = (item: { id: string }, qty = 1_000, note = "") => ({ id: randomUUID(), itemId: item.id, qty, note });
const order = async (lines: object[], over: object = {}): Promise<Order> => {
  const body = { id: randomUUID(), kind: "dine_in", tableId: await table(), guests: 2, lines, ...over };
  const res = await waiter("POST", "/api/orders", body);
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return res.body;
};
const cash = (total: number) => ({ id: randomUUID(), discount: 0, expectedTotal: total, payments: [{ method: "cash", tendered: total }] });
const pay = (o: Order, total: number, lineIds = o.lines.map((l) => l.id), over: object = {}) => ({ ...cash(total), lineIds, ...over });
const read = async (id: string): Promise<Order> => (await waiter("GET", `/api/orders/${id}`)).body;

describe("orders", () => {
  it("goes from the table to the kitchen, back to the table, and to the till", async () => {
    const o = await order([line(karahi, 1_000, "Less spicy"), line(naan, 4_000), line(water, 2_000)]);
    expect(o).toMatchObject({ due: 212_000, cooking: 2, ready: 0 });
    const [ticket] = (await kitchen("GET", "/api/kitchen")).body.filter((t: { id: string }) => t.id === o.id);
    expect(ticket.lines.map((l: { name: string; note: string }) => [l.name, l.note])).toEqual([["Chicken karahi", "Less spicy"], ["Naan", ""]]);
    await kitchen("POST", "/api/kitchen/ready", { lineIds: ticket.lines.map((l: { id: string }) => l.id), ready: true });
    expect(await read(o.id)).toMatchObject({ cooking: 0, ready: 2 });
    expect((await waiter("POST", `/api/orders/${o.id}/serve`)).body).toMatchObject({ ready: 0 });

    const { status, body: sale } = await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 212_000));
    expect([status, sale.total]).toEqual([201, 212_000]);
    expect((await read(o.id)).closedAt).not.toBeNull();
    const [{ qty } = { qty: 0 }] = await shop.sql<{ qty: number }[]>`select qty from stock where item_id = ${water.id}`;
    expect(qty).toBe(8_000);
    expect((await waiter("POST", `/api/orders/${o.id}/lines`, { lines: [line(naan)] })).body.code).toBe("order_closed");
  });

  it("keeps one order on a table, even when two waiters open it at once", async () => {
    const tableId = await table();
    const tries = await Promise.all([waiter, cashier, manager].map((w) => w("POST", "/api/orders", { id: randomUUID(), kind: "dine_in", tableId, lines: [line(naan)] })));
    expect(tries.map((t) => t.status).toSorted()).toEqual([201, 409, 409]);
    const other = await order([line(naan)]);
    expect((await waiter("PATCH", `/api/orders/${other.id}`, { tableId })).body.code).toBe("table_in_use");
    expect((await waiter("PATCH", `/api/orders/${other.id}`, { tableId: await table("Garden 1") })).body.tableName).toBe("Garden 1");
  });

  it("sends a dish to the kitchen once when the answer got lost", async () => {
    const o = await order([line(naan)]);
    const more = { lines: [line(karahi)] };
    for (let i = 0; i < 2; i++) expect((await waiter("POST", `/api/orders/${o.id}/lines`, more)).body.lines).toHaveLength(2);
    more.lines[0]!.qty = 2_000;
    expect((await waiter("POST", `/api/orders/${o.id}/lines`, more)).body.code).toBe("already_saved");
  });

  it("charges the price from when the dish was ordered", async () => {
    const soup = (await manager("POST", "/api/dishes", { name: "Soup", price: 30_000, barcode: null, unit: "pc", cost: 0, taxRate: 0, reorderLevel: 0, kitchen: true })).body;
    const o = await order([line(soup)]);
    await manager("PATCH", `/api/dishes/${soup.id}`, { price: 99_000, kitchen: false });
    expect((await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 30_000))).status).toBe(201);
    expect((await order([line(soup)])).cooking).toBe(0);
  });

  it("splits a bill, and charges each dish once when two tills take money together", async () => {
    const o = await order([line(karahi), line(naan, 2_000)]);
    const [first, second] = o.lines as [Order["lines"][0], Order["lines"][0]];
    const bill = pay(o, 180_000, [first.id]);
    const tries = await Promise.all([cashier("POST", `/api/orders/${o.id}/pay`, bill), cashier("POST", `/api/orders/${o.id}/pay`, bill),
      manager("POST", `/api/orders/${o.id}/pay`, pay(o, 180_000, [first.id]))]);
    expect(new Set(tries.filter((t) => t.status === 201).map((t) => t.body.id)).size).toBe(1);
    // Whichever till won, the other is told the order changed.
    expect(tries.filter((t) => t.status !== 201).every((t) => t.body.code === "order_changed")).toBe(true);
    expect(await read(o.id)).toMatchObject({ closedAt: null, due: 8_000 });
    await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 8_000, [second.id]));
    expect((await read(o.id)).closedAt).not.toBeNull();
  });

  it("adds service to a table and the delivery fee to a delivery", async () => {
    await owner("PUT", "/api/restaurant", { serviceRate: 5_000 });
    const o = await order([line(karahi)]);
    expect(o.due).toBe(189_000);
    expect((await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 180_000))).body.code).toBe("price_changed");
    expect((await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 189_000))).body.lines[1]).toMatchObject({ name: "Service charge", total: 9_000 });
    const home = { kind: "delivery", tableId: null, address: "House 4, Street 9", deliveryFee: 15_000 };
    expect((await waiter("POST", "/api/orders", { id: randomUUID(), ...home, address: " ", lines: [line(naan)] })).body.message).toContain("address");
    const d = await order([line(naan), line(karahi)], home);
    expect((await cashier("POST", `/api/orders/${d.id}/pay`, pay(d, 19_000, [d.lines[0]!.id]))).status).toBe(201);
    expect((await read(d.id)).due).toBe(180_000);
    expect((await cashier("POST", `/api/orders/${d.id}/pay`, pay(d, 180_000, [d.lines[1]!.id]))).status).toBe(201);
    await owner("PUT", "/api/restaurant", { serviceRate: 0 });
  });

  it("won't settle a second order with the first one's payment", async () => {
    const [a, b] = [await order([line(naan)]), await order([line(naan)])];
    const bill = pay(a, 4_000, [a.lines[0]!.id]);
    expect((await cashier("POST", `/api/orders/${a.id}/pay`, bill)).status).toBe(201);
    expect((await cashier("POST", `/api/orders/${b.id}/pay`, { ...bill, lineIds: [b.lines[0]!.id] })).body.code).toBe("id_reused");
    expect(await read(b.id)).toMatchObject({ closedAt: null, due: 4_000 });
  });

  it("bills a dish that ran out after it was served", async () => {
    const kheer = (await manager("POST", "/api/dishes", { name: "Kheer", price: 20_000, barcode: null, unit: "pc", cost: 0, taxRate: 0, reorderLevel: 0, kitchen: true })).body;
    const o = await order([line(kheer)]);
    await manager("PATCH", `/api/dishes/${kheer.id}`, { active: false, kitchen: true });
    expect((await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 20_000))).status).toBe(201);
  });

  it("logs a changed delivery fee, and still charges it when the rest is cancelled", async () => {
    const o = await order([line(naan), line(karahi)], { kind: "delivery", tableId: null, address: "House 4", deliveryFee: 15_000 });
    await waiter("PATCH", `/api/orders/${o.id}`, { deliveryFee: 10_000 });
    const [log] = await shop.sql`select detail from audit_log where action = 'order.fee' and entity_id = ${o.id}`;
    expect(log!.detail).toMatchObject({ from: { deliveryFee: 15_000 }, to: { deliveryFee: 10_000 } });
    expect((await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 14_000, [o.lines[0]!.id]))).status).toBe(201);
    await manager("POST", `/api/orders/${o.id}/cancel`, { lineIds: [o.lines[1]!.id], reason: "Too late" });
    expect((await read(o.id)).closedAt).not.toBeNull();
  });

  it("lets only a manager cancel, with a reason, and never something already paid", async () => {
    const o = await order([line(karahi), line(naan)]);
    const [first, second] = o.lines.map((l) => l.id) as [string, string];
    const cancel = (lineIds: string[]) => ({ lineIds, reason: "Customer left" });
    expect((await cashier("POST", `/api/orders/${o.id}/cancel`, cancel([first]))).status).toBe(403);
    await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 180_000, [first]));
    await manager("POST", `/api/orders/${o.id}/cancel`, cancel([first, second]));
    const after = await read(o.id);
    expect(after.lines.map((l) => l.cancelledAt === null)).toEqual([true, false]);
    expect(after.closedAt).not.toBeNull();
    const log = await shop.sql`select detail from audit_log where action = 'order.cancel' and entity_id = ${o.id}`;
    expect(log).toHaveLength(1);
    expect(log[0]!.detail).toMatchObject({ name: "Naan", amount: 4_000, reason: "Customer left" });
  });

  it("keeps a paid takeaway on the board until it is handed over", async () => {
    const o = await order([line(naan)], { kind: "takeaway", tableId: null, name: "Sana" });
    await cashier("POST", `/api/orders/${o.id}/pay`, pay(o, 4_000));
    const listed = async () => (await waiter("GET", "/api/orders")).body.some((x: Order) => x.id === o.id);
    expect(await listed()).toBe(true);
    await kitchen("POST", "/api/kitchen/ready", { lineIds: [o.lines[0]!.id], ready: true });
    expect(await listed()).toBe(true);
    await waiter("POST", `/api/orders/${o.id}/serve`);
    expect(await listed()).toBe(false);
  });

  it("does not show or change another branch's orders", async () => {
    const o = await order([line(naan)]);
    const { body: city } = await owner("POST", "/api/branches", { name: "City" });
    const staff = (await owner("GET", "/api/staff")).body as { id: string; code: string }[];
    await owner("PATCH", `/api/staff/${staff.find((s) => s.code === "cashier2")!.id}`, { branchId: city.id });
    const far = await shop.as("cashier2");
    expect((await far("GET", "/api/orders")).body).toEqual([]);
    expect((await far("GET", "/api/tables")).body).toEqual([]);
    for (const [url, body] of [["pay", pay(o, 4_000)], ["lines", { lines: [line(naan)] }], ["serve", undefined]] as const) {
      expect((await far("POST", `/api/orders/${o.id}/${url}`, body)).status).toBe(404);
    }
  });
});

it("lets each role do its own job and no more", async () => {
  const floor = ["waiter", "cashier", "manager"];
  expect(await checkAccess(shop, {
    "GET /api/tables": floor, "POST /api/tables": [], "PATCH /api/tables/:id": [],
    "GET /api/restaurant": floor, "PUT /api/restaurant": [],
    "GET /api/dishes": ["manager"], "POST /api/dishes": ["manager"], "PATCH /api/dishes/:id": ["manager"],
    "GET /api/orders": floor, "POST /api/orders": floor, "GET /api/orders/:id": floor, "PATCH /api/orders/:id": floor,
    "POST /api/orders/:id/lines": floor, "POST /api/orders/:id/serve": floor,
    "POST /api/orders/:id/cancel": ["manager"], "POST /api/orders/:id/pay": ["cashier", "manager"],
    "GET /api/kitchen": ["kitchen", "manager"], "POST /api/kitchen/ready": ["kitchen", "manager"],
    // The core's own routes, for the roles this app adds.
    "GET /api/items": floor, "GET /api/sales?from=2026-01-01&to=2026-01-02": ["cashier", "manager"], "POST /api/sales": ["cashier", "manager"],
    "GET /api/customers": ["cashier", "manager"], "GET /api/shift": ["cashier", "manager"], "GET /api/reports?from=2026-01-01&to=2026-01-02": ["manager"],
  }, ["/api/tables", "/api/restaurant", "/api/dishes", "/api/orders", "/api/kitchen"])).toEqual([]);
});
