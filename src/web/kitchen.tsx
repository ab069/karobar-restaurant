import { formatDecimal } from "karobar-core/shared";
import { api, Loaded, useLang, useLoad, useToast } from "karobar-core/ui";
import type { Ticket } from "../shared.ts";
import { useMinutes } from "./orders.tsx";

/** Minutes until a ticket is shown as late. */
const LATE = 20;

export function KitchenScreen() {
  const { t } = useLang();
  const toast = useToast();
  const minutes = useMinutes();
  const tickets = useLoad<Ticket[]>("/kitchen", 4_000);
  const mark = async (lineIds: string[], ready: boolean) => {
    try { await api("POST", "/kitchen/ready", { lineIds, ready }); } catch (e) { toast(t((e as Error).message)); }
    await tickets.reload();
  };
  return (
    <section className="wide">
      <h1>{t("Kitchen")}</h1>
      <Loaded from={tickets}>{(all) => all.length === 0 ? <p className="quiet">{t("Nothing to cook. New orders appear here by themselves.")}</p> : (
        <ol className="tickets">{all.map((ticket) => {
          const cooking = ticket.lines.filter((l) => !l.readyAt);
          const waited = minutes(cooking[0]?.addedAt ?? ticket.lines[0]!.addedAt);
          return (
            <li key={ticket.id} className="ledger">
              <header>
                <h2><bdi>{ticket.tableName ?? t(ticket.kind)}</bdi> <small className="num" dir="ltr">#{ticket.number}</small></h2>
                <span className={waited >= LATE ? "tag" : "when"}>{t("{n} min", { n: waited })}</span>
              </header>
              {ticket.name && <p><bdi>{ticket.name}</bdi></p>}
              {ticket.note && <p className="note"><bdi>{ticket.note}</bdi></p>}
              <ul>{ticket.lines.map((l) => (
                <li key={l.id}><button type="button" aria-pressed={!!l.readyAt} onClick={() => void mark([l.id], !l.readyAt)}>
                  <span className="count num">{formatDecimal(l.qty, 3)}</span>
                  <span><bdi>{l.name}</bdi>{l.note && <small><bdi>{l.note}</bdi></small>}</span>
                </button></li>
              ))}</ul>
              <button type="button" className="pay" onClick={() => void mark(cooking.map((l) => l.id), true)}>{t("All ready")}</button>
            </li>
          );
        })}</ol>
      )}</Loaded>
    </section>
  );
}
