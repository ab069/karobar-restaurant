create table restaurant_settings (
  id           int primary key default 1 check (id = 1),
  service_rate int not null default 0 check (service_rate between 0 and 100000) -- thousandths of a percent, on dine-in bills
);
insert into restaurant_settings default values;

-- Dishes are core items. This holds what only a restaurant needs to know about one.
create table dishes (
  item_id uuid primary key references items (id),
  kitchen boolean not null default true -- false for things handed over as they are, such as a bottle of water
);

create table dining_tables (
  id         uuid primary key default uuidv7(),
  branch_id  uuid not null references branches (id),
  name       text not null check (name <> ''),
  area       text not null default '',
  seats      int not null default 4 check (seats between 1 and 100),
  active     boolean not null default true,
  unique (branch_id, name)
);

create table orders (
  id           uuid primary key, -- made by the browser, so a retry can't open two
  number       bigint generated always as identity unique,
  branch_id    uuid not null references branches (id),
  kind         text not null check (kind in ('dine_in', 'takeaway', 'delivery')),
  table_id     uuid references dining_tables (id),
  guests       int not null default 1 check (guests between 1 and 500),
  name         text not null default '',
  phone        text not null default '',
  address      text not null default '',
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  note         text not null default '',
  opened_by    uuid not null references staff (id),
  opened_at    timestamptz not null default now(),
  closed_at    timestamptz, -- set when everything on it is paid or cancelled
  check ((kind = 'dine_in') = (table_id is not null)),
  check (kind <> 'delivery' or address <> '')
);
create unique index one_open_order_per_table on orders (table_id) where closed_at is null;
create index on orders (branch_id) where closed_at is null;

create table order_lines (
  id          uuid primary key, -- made by the browser
  position    bigint generated always as identity, -- dishes sent together share a time
  order_id    uuid not null references orders (id),
  item_id     uuid not null references items (id),
  name        text not null,
  unit        text not null,
  qty         bigint not null check (qty > 0),
  price       bigint not null, -- as it was when ordered
  tax_rate    int not null,
  note        text not null default '',
  kitchen     boolean not null,
  added_by    uuid not null references staff (id),
  added_at    timestamptz not null default now(),
  ready_at    timestamptz,
  served_at   timestamptz,
  cancelled_at timestamptz,
  sale_id     uuid references sales (id), -- the bill it was paid on
  check (cancelled_at is null or sale_id is null)
);
create index on order_lines (order_id);
create index on order_lines (added_at) where kitchen and served_at is null and cancelled_at is null;
