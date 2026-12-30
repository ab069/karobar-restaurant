import { can, discountNeedsManager, formatDecimal, parseDecimal, priceCart, QTY, type Item, type Me, type Sale } from "karobar-core/shared";
import {
  api, Checkout, Dialog, edited, Field, Form, Loaded, Money, newId, readMoney, Select, Shelf, useLang, useLoad, useSettings, useToast,
} from "karobar-core/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { billLines, stillDue, type Order, type OrderKind, type OrderLine, type OrderSummary, type Table } from "../shared.ts";

const REFRESH = 5_000;
/** What is open: a saved order, or a new one that has no dishes yet. */
type Open = { id: string } | { kind: OrderKind; table: Table | null };

export function OrdersScreen({ me }: { me: Me }) {
  const [open, setOpen] = useState<Open>();
  return open ? <OrderScreen key={"id" in open ? open.id : "new"} me={me} open={open} onBack={() => setOpen(undefined)} /> : <Floor onOpen={setOpen} />;
}

/** Minutes since a time, kept up to date. */
export function useMinutes() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return (since: string) => Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
}

function Floor({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useLang();
  const tables = useLoad<Table[]>("/tables", REFRESH);
  const orders = useLoad<OrderSummary[]>("/orders", REFRESH);
  const minutes = useMinutes();
  const byId = new Map(orders.data?.map((o) => [o.id, o]));
  const away = orders.data?.filter((o) => o.kind !== "dine_in" || o.closedAt) ?? [];
  const state = (o: OrderSummary) => (
    <>
      <span className="when">{t("{n} min", { n: minutes(o.openedAt) })}</span>
      {o.ready > 0 ? <span className="tag paid">{t("Ready to serve")}</span> : o.cooking > 0 && <span className="tag wait">{t("Cooking")}</span>}
    </>
  );
  return (
    <section className="wide">
      <div className="title"><h1>{t("Orders")}</h1><div className="actions">
        <button type="button" className="primary" onClick={() => onOpen({ kind: "takeaway", table: null })}>{t("New takeaway")}</button>
        <button type="button" className="primary" onClick={() => onOpen({ kind: "delivery", table: null })}>{t("New delivery")}</button>
      </div></div>
      <Loaded from={tables}>{(all) => all.length === 0 ? <p className="quiet">{t("No tables yet. The owner can add them in Settings.")}</p> : (
        [...new Set(all.map((x) => x.area))].map((area) => (
          <div key={area} className="area">
            {area && <h2><bdi>{area}</bdi></h2>}
            <ul className="tables">{all.filter((x) => x.area === area).map((table) => {
              const order = table.orderId ? byId.get(table.orderId) : undefined;
              return (
                <li key={table.id}>
                  <button type="button" className={table.orderId ? "busy" : ""} onClick={() => onOpen(table.orderId ? { id: table.orderId } : { kind: "dine_in", table })}>
                    <strong><bdi>{table.name}</bdi></strong>
                    {order ? <>{state(order)}<Money value={order.due} /></> : <span className="when">{table.orderId ? t("Open") : t("{n} seats", { n: table.seats })}</span>}
                  </button>
                </li>
              );
            })}</ul>
          </div>
        ))
      )}</Loaded>
      <h2>{t("Takeaway and delivery")}</h2>
      <Loaded from={orders}>{() => away.length === 0 ? <p className="quiet">{t("Nothing waiting.")}</p> : (
        <div className="scroll"><table className="ledger rows">
          <thead><tr><th>{t("Order")}</th><th>{t("For")}</th><th>{t("Progress")}</th><th className="end">{t("To pay")}</th></tr></thead>
          <tbody>{away.map((o) => (
            <tr key={o.id}>
              <td><button type="button" className="link" onClick={() => onOpen({ id: o.id })}>{t(o.kind)} <bdi dir="ltr" className="num">#{o.number}</bdi></button></td>
              <td><bdi>{o.name || o.tableName}</bdi> <bdi dir="ltr" className="num quiet">{o.phone}</bdi></td>
              <td className="state">{state(o)}</td>
              <td className="end">{o.closedAt ? <span className="tag paid">{t("Paid")}</span> : <Money value={o.due} />}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}</Loaded>
    </section>
  );
}

interface Draft { id: string; item: Item; qty: number; note: string }

function OrderScreen({ me, open, onBack }: { me: Me; open: Open; onBack: () => void }) {
  const { t } = useLang();
  const toast = useToast();
  const items = useLoad<Item[]>("/items");
  const restaurant = useLoad<{ serviceRate: number }>("/restaurant");
  const { settings } = useSettings();
  const [id] = useState(() => ("id" in open ? open.id : newId()));
  const [order, setOrder] = useState<Order>();
  const [error, setError] = useState<Error>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [details, setDetails] = useState({ guests: 1, name: "", phone: "", address: "", deliveryFee: 0, note: "" });
  const [dialog, setDialog] = useState<"details" | "pay" | "cancel" | "leave" | { note: Draft }>();
  const [sending, setSending] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);
  const saved = "id" in open || order !== undefined;
  const kind = "id" in open ? order?.kind : open.kind;

  const take = useCallback((fresh: Order) => {
    setOrder(fresh);
    setError(undefined);
    // Anything the server already has is no longer waiting to be sent, even if its answer got lost.
    // What was added to a dish while it was being sent is kept, as a new one.
    const known = new Map(fresh.lines.map((l) => [l.id, l.qty]));
    setDrafts((now) => now.flatMap((d) => {
      const sent = known.get(d.id);
      return sent === undefined ? d : d.qty > sent ? { ...d, id: newId(), qty: d.qty - sent } : [];
    }));
  }, []);
  const load = useCallback(async () => {
    try { take(await api<Order>("GET", `/orders/${id}`)); } catch (e) { setError(e as Error); }
  }, [id, take]);
  useEffect(() => {
    if (!saved) return;
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, REFRESH);
    return () => clearInterval(timer);
  }, [saved, load]);

  const add = (item: Item) => setDrafts((now) => now.some((d) => d.item.id === item.id && !d.note)
    ? now.map((d) => (d.item.id === item.id && !d.note ? { ...d, qty: d.qty + QTY } : d))
    : [...now, { id: newId(), item, qty: QTY, note: "" }]);
  const step = (draft: Draft, by: number) => setDrafts((now) => now.flatMap((d) => d.id !== draft.id ? d : d.qty + by > 0 ? { ...d, qty: d.qty + by } : []));

  const send = async () => {
    if (kind === "delivery" && !saved && !details.address) { setDialog("details"); return; }
    setSending(true);
    const lines = drafts.map((d) => ({ id: d.id, itemId: d.item.id, qty: d.qty, note: d.note }));
    try {
      take(await (saved ? api<Order>("POST", `/orders/${id}/lines`, { lines })
        : api<Order>("POST", "/orders", { id, kind, tableId: "table" in open ? open.table?.id ?? null : null, ...details, lines })));
      toast(t("Sent to the kitchen"));
    } catch (e) {
      // It may have arrived although the answer didn't. Ask before anything can be changed and sent again.
      await api<Order>("GET", `/orders/${id}`).then(take, () => {});
      setError(e as Error);
    } finally {
      setSending(false);
    }
  };
  const back = () => (drafts.length > 0 ? setDialog("leave") : onBack());

  const lines = order?.lines.filter((l) => !l.cancelledAt) ?? [];
  const unpaid = lines.filter((l) => !l.saleId);
  const picked = drafts.map((d) => ({ itemId: d.item.id, name: d.item.name, unit: d.item.unit, qty: d.qty, price: d.item.price, taxRate: d.item.taxRate }));
  const bill = order ?? { kind: kind ?? "takeaway", deliveryFee: details.deliveryFee, serviceRate: restaurant.data?.serviceRate ?? 0, lines: [] };
  const due = stillDue(bill, settings.pricesIncludeTax, picked);
  const title = order?.tableName ?? ("table" in open && open.table ? open.table.name : kind ? t(kind) : t("Order"));

  return (
    <div className="till">
      <Shelf items={items} me={me} onPick={add} searchBox={searchBox} />
      <section className="bill ledger order" aria-label={t("Order")}>
        <header>
          <button type="button" onClick={back}>{t("Back")}</button>
          <h1><bdi>{title}</bdi> {order && <small className="num" dir="ltr">#{order.number}</small>}</h1>
          <button type="button" onClick={() => setDialog("details")}>{t("Details")}</button>
        </header>
        <div className="scroll-lines">
          {lines.length === 0 && drafts.length === 0 && <p className="quiet empty">{t("Pick dishes, then send them to the kitchen.")}</p>}
          {lines.length > 0 && <ul className="lines">{lines.map((l) => (
            <li key={l.id}>
              <span className="count num">{formatDecimal(l.qty, 3)}</span>
              <span className="what"><bdi>{l.name}</bdi>{l.note && <small><bdi>{l.note}</bdi></small>}</span>
              <Money value={Math.round((l.price * l.qty) / QTY)} />
              <Progress line={l} />
            </li>
          ))}</ul>}
          {drafts.length > 0 && <>
            <h2>{t("Not sent yet")}</h2>
            <ul className="lines drafts">{drafts.map((d) => (
              <li key={d.id}>
                <span className="count num">{formatDecimal(d.qty, 3)}</span>
                <span className="what"><bdi>{d.item.name}</bdi>
                  <button type="button" className="link" disabled={sending} onClick={() => setDialog({ note: d })}>{d.note ? <bdi>{d.note}</bdi> : t("Add a note")}</button></span>
                <span className="steps">
                  <button type="button" aria-label={t("One less {name}", { name: d.item.name })} onClick={() => step(d, -QTY)}>−</button>
                  <button type="button" aria-label={t("One more {name}", { name: d.item.name })} onClick={() => step(d, QTY)}>+</button>
                </span>
              </li>
            ))}</ul>
          </>}
        </div>
        <div className="sum">
          {error && <p className="short" role="alert">{t(error.message)}</p>}
          <dl><div className="total"><dt>{t("To pay")}</dt><dd aria-live="polite"><Money value={due} /></dd></div></dl>
          {drafts.length > 0 && <button type="button" className="pay" disabled={sending} aria-busy={sending} onClick={() => void send()}>{t("Send to the kitchen")}</button>}
          {drafts.length === 0 && (order?.ready ?? 0) > 0 && (
            <button type="button" className="primary" onClick={() => api<Order>("POST", `/orders/${id}/serve`).then(take, setError)}>
              {t(kind === "dine_in" ? "Served: {n} ready" : "Handed over: {n} ready", { n: order!.ready })}</button>
          )}
          {drafts.length === 0 && unpaid.length > 0 && can(me, "orders.pay") && (
            <button type="button" className="pay" onClick={() => setDialog("pay")}>{t("Take payment")}</button>
          )}
          {unpaid.length > 0 && can(me, "orders.cancel") && <button type="button" className="plain" onClick={() => setDialog("cancel")}>{t("Cancel dishes")}</button>}
        </div>
      </section>

      {dialog === "details" && kind && (
        <Details me={me} kind={kind} order={order} now={order ?? details} onClose={() => setDialog(undefined)} onSaved={(next) => {
          if ("number" in next) take(next as Order); else setDetails(next);
          setDialog(undefined);
        }} />
      )}
      {dialog === "pay" && order && <PayOrder me={me} order={order} unpaid={unpaid} onClose={async (paid) => {
        setDialog(undefined);
        await load();
        if (paid && unpaid.length === paid) onBack();
      }} />}
      {dialog === "cancel" && order && <CancelDishes order={order} lines={unpaid} onClose={() => setDialog(undefined)} onDone={(next) => {
        setDialog(undefined);
        take(next);
        if (next.closedAt) onBack();
      }} />}
      {dialog === "leave" && (
        <Dialog title={t("Leave without sending?")} onClose={() => setDialog(undefined)}>
          <p>{t("{n} dishes have not gone to the kitchen. They will be lost.", { n: drafts.length })}</p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => setDialog(undefined)}>{t("Stay here")}</button>
            <button type="button" onClick={onBack}>{t("Leave")}</button>
          </div>
        </Dialog>
      )}
      {typeof dialog === "object" && (
        <Dialog title={dialog.note.item.name} onClose={() => setDialog(undefined)}>
          <Form submit={t("Save")} onSubmit={async (data) => {
            const note = String(data.get("note")).trim();
            setDrafts((now) => now.map((d) => (d.id === dialog.note.id ? { ...d, note } : d)));
            setDialog(undefined);
          }}>
            <Field label={t("Note for the kitchen")} name="note" defaultValue={dialog.note.note} maxLength={200} autoFocus placeholder={t("Less spicy, no onion")} />
          </Form>
        </Dialog>
      )}
    </div>
  );
}

function Progress({ line }: { line: OrderLine }) {
  const { t } = useLang();
  if (line.saleId) return <span className="tag paid">{t("Paid")}</span>;
  if (!line.kitchen || line.servedAt) return <span />;
  return line.readyAt ? <span className="tag paid">{t("Ready")}</span> : <span className="tag wait">{t("Cooking")}</span>;
}

type DetailFields = { guests: number; name: string; phone: string; address: string; deliveryFee: number; note: string };
function Details({ me, kind, order, now, onClose, onSaved }: {
  me: Me; kind: OrderKind; order: Order | undefined; now: DetailFields; onClose: () => void; onSaved: (next: DetailFields | Order) => void;
}) {
  const { t } = useLang();
  const [was] = useState(order);
  const tables = useLoad<Table[]>("/tables");
  const free = tables.data?.filter((x) => !x.orderId || x.id === order?.tableId) ?? [];
  const closed = !!order?.closedAt || !can(me, "orders.write");
  return (
    <Dialog title={t("Order details")} onClose={onClose}>
      <Form submit={t("Save")} onSubmit={async (data) => {
        const text = (key: string) => String(data.get(key) ?? "").trim();
        const guests = kind === "dine_in" ? Number(text("guests")) : 1;
        if (!Number.isInteger(guests) || guests < 1) throw new Error("Enter how many guests there are");
        const next = { guests, name: text("name"), phone: text("phone"), address: text("address"), note: text("note"), deliveryFee: kind === "delivery" ? readMoney(data, "deliveryFee") : 0 };
        const tableId = text("tableId");
        if (!was) { onSaved(next); return; }
        const changes = edited(was, { ...next, ...(tableId ? { tableId } : {}) });
        onSaved(Object.keys(changes).length > 0 ? await api<Order>("PATCH", `/orders/${was.id}`, changes) : was);
      }}>
        <fieldset className="form" disabled={closed}>
          {kind === "dine_in" && order && free.length > 0 && <Select label={t("Table")} name="tableId" defaultValue={order.tableId ?? ""} options={free.map((x) => [x.id, x.name])} />}
          {kind === "dine_in" && <Field label={t("Guests")} name="guests" type="number" min={1} max={500} defaultValue={now.guests} required dir="ltr" />}
          <Field label={t("Name")} name="name" defaultValue={now.name} maxLength={120} />
          {kind !== "dine_in" && <Field label={t("Phone")} name="phone" type="tel" defaultValue={now.phone} maxLength={40} dir="ltr" />}
          {kind === "delivery" && <>
            <Field label={t("Address")} name="address" defaultValue={now.address} required maxLength={300} />
            <Field label={t("Delivery fee")} name="deliveryFee" inputMode="decimal" defaultValue={formatDecimal(now.deliveryFee, 2)} required dir="ltr" />
          </>}
          <Field label={t("Note")} name="note" defaultValue={now.note} maxLength={300} hint={t("The kitchen sees this.")} />
        </fieldset>
      </Form>
    </Dialog>
  );
}

function PayOrder({ me, order, unpaid, onClose }: { me: Me; order: Order; unpaid: OrderLine[]; onClose: (paidLines?: number) => void }) {
  const { t } = useLang();
  const { settings } = useSettings();
  // Kept from when the screen opened, so a dish added by a waiter meanwhile can't slip into the bill unseen.
  const [bill] = useState(unpaid);
  const [chosen, setChosen] = useState(() => new Set(bill.map((l) => l.id)));
  const [discountText, setDiscountText] = useState("");
  const [paying, setPaying] = useState(false);
  const lines = bill.filter((l) => chosen.has(l.id));
  const all = billLines(order, lines);
  const discount = discountText.trim() === "" ? 0 : parseDecimal(discountText, 2);
  const full = priceCart(all, 0, settings.pricesIncludeTax);
  const problem = lines.length === 0 ? "Choose what to pay for" : discount === null || discount > full.subtotal ? "Enter a discount no larger than the bill"
    : discountNeedsManager(discount, full.subtotal) && !can(me, "sales.discount") ? "A discount this large needs a manager" : null;
  const priced = problem ? full : priceCart(all, discount!, settings.pricesIncludeTax);
  if (paying) {
    return <Checkout total={priced.total} onClose={(sale) => (sale ? onClose(lines.length) : setPaying(false))}
      send={(paid) => api<Sale>("POST", `/orders/${order.id}/pay`, { ...paid, discount: priced.discount, lineIds: lines.map((l) => l.id) })} />;
  }
  return (
    <Dialog title={t("Bill")} onClose={() => onClose()}>
      <p className="hint">{t("To split the bill, untick what someone else will pay for.")}</p>
      <ul className="split">{bill.map((l) => (
        <li key={l.id}><label className="check"><input type="checkbox" checked={chosen.has(l.id)} onChange={(e) => setChosen((now) => {
          const next = new Set(now);
          if (e.target.checked) next.add(l.id); else next.delete(l.id);
          return next;
        })} /><span className="num">{formatDecimal(l.qty, 3)}</span> <bdi>{l.name}</bdi></label><Money value={Math.round((l.price * l.qty) / QTY)} /></li>
      ))}</ul>
      <dl className="ledger facts">
        {all.slice(lines.length).map((l) => <div key={l.name}><dt>{t(l.name)}</dt><dd><Money value={l.price} /></dd></div>)}
        {priced.tax > 0 && <div><dt>{t(settings.pricesIncludeTax ? "Tax included" : "Tax")}</dt><dd><Money value={priced.tax} /></dd></div>}
        <div className="grand"><dt>{t("Total")}</dt><dd><Money value={priced.total} /></dd></div>
      </dl>
      <Field label={t("Discount")} value={discountText} inputMode="decimal" dir="ltr" placeholder="0" onChange={(e) => setDiscountText(e.target.value)} />
      <p className="short" role="alert">{problem && t(problem)}</p>
      <button type="button" className="pay" disabled={!!problem} onClick={() => setPaying(true)}>{t("Take payment")}</button>
    </Dialog>
  );
}

function CancelDishes({ order, lines, onClose, onDone }: { order: Order; lines: OrderLine[]; onClose: () => void; onDone: (order: Order) => void }) {
  const { t } = useLang();
  return (
    <Dialog title={t("Cancel dishes")} onClose={onClose}>
      <Form submit={t("Cancel these dishes")} onSubmit={async (data) => {
        const lineIds = data.getAll("line");
        if (lineIds.length === 0) throw new Error("Choose the dishes to cancel");
        onDone(await api<Order>("POST", `/orders/${order.id}/cancel`, { lineIds, reason: data.get("reason") }));
      }}>
        <div>{lines.map((l) => (
          <label key={l.id} className="check"><input type="checkbox" name="line" value={l.id} /><span className="num">{formatDecimal(l.qty, 3)}</span> <bdi>{l.name}</bdi></label>
        ))}</div>
        <Field label={t("Reason")} name="reason" required maxLength={200} />
      </Form>
    </Dialog>
  );
}
