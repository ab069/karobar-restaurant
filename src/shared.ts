import { mulDiv, priceCart, QTY } from "karobar-core/shared";

export const orderKinds = ["dine_in", "takeaway", "delivery"] as const;
export type OrderKind = (typeof orderKinds)[number];

export interface Table {
  id: string; name: string; area: string; seats: number; active: boolean;
  /** The order open on it now, if any. */
  orderId: string | null;
}
export interface OrderLine {
  id: string; itemId: string; name: string; unit: string; qty: number; price: number; taxRate: number; note: string; kitchen: boolean;
  addedAt: string; readyAt: string | null; servedAt: string | null; cancelledAt: string | null; saleId: string | null;
}
export interface OrderSummary {
  id: string; number: number; kind: OrderKind; tableId: string | null; tableName: string | null; guests: number;
  name: string; phone: string; address: string; deliveryFee: number; note: string; openedAt: string; closedAt: string | null; openedBy: string;
  /** What is still to pay, with service, delivery and tax. */
  due: number;
  /** Dishes the kitchen has finished that are not on the table yet. */
  ready: number;
  /** Dishes the kitchen is still working on. */
  cooking: number;
}
export interface Order extends OrderSummary { lines: OrderLine[]; serviceRate: number }
export interface Ticket { id: string; number: number; kind: OrderKind; tableName: string | null; name: string; note: string; lines: OrderLine[] }

type Billable = Pick<OrderLine, "itemId" | "name" | "unit" | "qty" | "price" | "taxRate">;
/**
 * The lines of a bill: the dishes, then service and delivery. The server charges
 * these and the screen adds up the same ones, so the two always agree.
 * Delivery goes on the first bill, so it is charged even if the rest is cancelled later. A `bill` that is being retried is still the first.
 */
export function billLines(order: Pick<Order, "kind" | "deliveryFee" | "serviceRate" | "lines">, lines: Billable[], bill?: string) {
  const first = order.lines.every((l) => l.saleId === null || l.saleId === bill);
  const dishes = lines.map(({ itemId, name, unit, qty, price, taxRate }) => ({ itemId, name, unit, qty, price, taxRate }));
  const extra = (name: string, price: number) => ({ name, unit: "", qty: QTY, price, taxRate: 0 });
  const food = dishes.reduce((n, l) => n + mulDiv(l.price, l.qty, QTY), 0);
  const service = order.kind === "dine_in" ? mulDiv(food, order.serviceRate, 100_000) : 0;
  return [
    ...dishes,
    ...(service > 0 ? [extra("Service charge", service)] : []),
    ...(first && lines.length > 0 && order.deliveryFee > 0 ? [extra("Delivery", order.deliveryFee)] : []),
  ];
}

/** What the party would pay now, with anything picked but not sent yet. */
export function stillDue(order: Parameters<typeof billLines>[0], pricesIncludeTax: boolean, picked: Billable[] = []): number {
  const unpaid = [...order.lines.filter((l) => !l.cancelledAt && !l.saleId), ...picked];
  return unpaid.length === 0 ? 0 : priceCart(billLines(order, unpaid), 0, pricesIncludeTax).total;
}
