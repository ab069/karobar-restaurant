# Karobar Restaurant

Tables, kitchen and till for a restaurant. It runs on one computer in the building and keeps working when the internet is down.

![The tables: H3 has guests and food ready to serve](docs/tables.png)

- **Tables, takeaway and delivery** on one screen, with what is cooking, what is ready and what is owed
- **Orders from any phone or tablet**: pick dishes, add a note, send. A dropped connection never sends a dish twice.
- **Kitchen screen**: tickets oldest first, late ones marked, tick dishes off as they are done
- **Split bills**, service charge, delivery fee, discounts, and cash, card, wallet, bank or account
- **No quiet cancellations**: once the kitchen has a dish, only a manager can cancel it, with a reason, and it is logged
- **Everything a till needs**: cash drawer, refunds, customers on account, stock for bottled goods, branches, reports, receipt printing
- **English and Urdu**, on a computer, tablet or phone

| Taking an order | The kitchen |
|---|---|
| <img src="docs/order.png" width="420" alt="Dishes on the left, the table's order on the right"> | <img src="docs/kitchen.png" width="420" alt="Two kitchen tickets with dishes to tick off"> |

> **Early version (0.1).** Try it alongside your current system before you rely on it. Not here yet: printed kitchen slips (the kitchen needs a screen), dish options with their own price (add "half" and "full" as two dishes), stock of ingredients by recipe, and joining two tables into one bill. The Urdu needs a native reader's review.

## Install

You need [Docker](https://docs.docker.com/get-docker/).

```sh
git clone https://github.com/ab069/karobar-restaurant.git
cd karobar-restaurant
cp .env.example .env        # then set DB_PASSWORD in it
docker compose up -d --build
docker compose exec app node src/create-owner.ts
```

Open <http://localhost:3000> and sign in with the staff code and PIN you just chose.

**Tablets and other computers** on the shop's network need the two settings explained in `.env`. Keep customers on a separate Wi-Fi.

**To update**, run `git pull` and then `docker compose up -d --build`. Your data stays.

**Backups** are made every hour the computer is on, one file for each day, into the `backups` folder. They are kept for 30 days. Set `BACKUP_DIR` in `.env` to a folder that Google Drive or OneDrive syncs, so a fire or a theft doesn't take them too. The number at the end of a file's name belongs to one installation. To bring a backup into a new, empty installation, use the name of your file here:

```sh
docker compose stop app backup
docker compose exec -T db dropdb -U karobar karobar
docker compose exec -T db createdb -U karobar karobar
docker compose exec -T db pg_restore -U karobar -d karobar --single-transaction < backups/karobar-2026-12-31-123456.dump
docker compose start app backup
```

## Who can do what

| | Kitchen | Waiter | Cashier | Manager | Owner |
|---|:-:|:-:|:-:|:-:|:-:|
| See tickets, mark dishes ready | ✓ | | | ✓ | ✓ |
| Take orders, serve, move tables | | ✓ | ✓ | ✓ | ✓ |
| Take payment, cash drawer, customers | | | ✓ | ✓ | ✓ |
| Cancel dishes, refunds, large discounts, menu, reports, activity | | | | ✓ | ✓ |
| Tables, service charge, staff, branches, settings | | | | | ✓ |

## Work on it

Needs Node 24. Tests run against a real PostgreSQL that is downloaded for you, and in a real browser.

```sh
npm install
npx playwright install chromium
npm test                             # rules, access and money
npm run build && npm run test:e2e    # the screens
```

To run it by hand, set `DATABASE_URL` to a PostgreSQL 18 database, then `npm run dev:server` and `npm run dev`.

Sign-in, items, billing, customers, branches and reports live in [karobar-core](https://github.com/ab069/karobar-core), with [a guide to how apps are built on it](https://github.com/ab069/karobar-core/blob/main/docs/BUILDING.md). Security: see [SECURITY.md](SECURITY.md).

## Licence

[AGPL-3.0](LICENSE). You may use, change and sell it. If you let people use a changed version, including over a network, you must offer them its source.
