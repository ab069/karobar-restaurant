import { formatDecimal, type Me } from "karobar-core/shared";
import { api, Dialog, edited, Field, Form, ItemsScreen, Loaded, readNumber, SettingsScreen, useLang, useLoad, useToast } from "karobar-core/ui";
import { useState } from "react";
import type { Table } from "../shared.ts";

export function MenuScreen({ me }: { me: Me }) {
  const { t } = useLang();
  const dishes = useLoad<{ itemId: string; kitchen: boolean }[]>("/dishes");
  return <ItemsScreen me={me} title={t("Menu")} extras={{
    fields: (item) => (
      <label className="check"><input type="checkbox" name="kitchen" defaultChecked={dishes.data?.find((d) => d.itemId === item?.id)?.kitchen ?? true} />{t("The kitchen makes this")}</label>
    ),
    save: async (data, body, item) => {
      const kitchen = data.has("kitchen");
      const before = dishes.data?.find((d) => d.itemId === item?.id)?.kitchen ?? true;
      await (item ? api("PATCH", `/dishes/${item.id}`, { ...body, ...edited({ kitchen: before }, { kitchen }) }) : api("POST", "/dishes", { ...body, kitchen }));
      await dishes.reload();
    },
  }} />;
}

export function SettingsPage() {
  return <><SettingsScreen /><RestaurantSettings /></>;
}

function RestaurantSettings() {
  const { t } = useLang();
  const toast = useToast();
  const rate = useLoad<{ serviceRate: number }>("/restaurant");
  const tables = useLoad<Table[]>("/tables?all=1");
  const [editing, setEditing] = useState<Table | "new">();
  const row = editing === "new" ? undefined : editing;
  return (
    <section className="narrow">
      <h2>{t("Service charge")}</h2>
      <Loaded from={rate}>{({ serviceRate }) => (
        <Form submit={t("Save service charge")} onSubmit={async (data) => {
          await api("PUT", "/restaurant", { serviceRate: readNumber(data, "serviceRate") });
          toast(t("Saved"));
        }}>
          <Field label={t("Service charge, %")} name="serviceRate" defaultValue={formatDecimal(serviceRate, 3)} inputMode="decimal" dir="ltr" hint={t("Added to dine-in bills. Use 0 for none.")} />
        </Form>
      )}</Loaded>
      <div className="title"><h2>{t("Tables")}</h2><button type="button" onClick={() => setEditing("new")}>{t("Add table")}</button></div>
      <Loaded from={tables}>{(all) => all.length === 0 ? <p className="quiet">{t("Add your tables to take dine-in orders.")}</p> : (
        <dl className="ledger facts">{all.map((x) => (
          <div key={x.id}><dt><bdi>{x.name}</bdi> {!x.active && <span className="tag">{t("Not in use")}</span>}<small><bdi>{x.area}</bdi> {t("{n} seats", { n: x.seats })}</small></dt>
            <dd><button type="button" className="link" aria-label={`${t("Edit")} ${x.name}`} onClick={() => setEditing(x)}>{t("Edit")}</button></dd></div>
        ))}</dl>
      )}</Loaded>
      {editing && (
        <Dialog title={t(row ? "Edit table" : "Add table")} onClose={() => setEditing(undefined)}>
          <Form submit={t("Save")} onSubmit={async (data) => {
            const body = { name: data.get("name"), area: data.get("area"), seats: Number(data.get("seats")) };
            if (row) {
              const changes = edited(row, { ...body, active: data.has("active") });
              if (Object.keys(changes).length > 0) await api("PATCH", `/tables/${row.id}`, changes);
            } else await api("POST", "/tables", body);
            setEditing(undefined);
            await tables.reload();
          }}>
            <Field label={t("Name or number")} name="name" defaultValue={row?.name} required maxLength={40} autoFocus />
            <Field label={t("Area (optional)")} name="area" defaultValue={row?.area} maxLength={40} hint={t("Such as Hall, Family or Garden")} />
            <Field label={t("Seats")} name="seats" type="number" min={1} max={100} defaultValue={row?.seats ?? 4} required dir="ltr" />
            {row && <label className="check"><input type="checkbox" name="active" defaultChecked={row.active} />{t("In use")}</label>}
          </Form>
        </Dialog>
      )}
    </section>
  );
}
