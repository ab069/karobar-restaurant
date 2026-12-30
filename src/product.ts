import { fileURLToPath } from "node:url";
import type { Product } from "karobar-core/server";
import { orderRoutes } from "./orders.ts";
import { setupRoutes } from "./setup.ts";

const path = (to: string) => fileURLToPath(new URL(to, import.meta.url));
const waiter = ["items.read", "orders.read", "orders.write"];
const cashier = [...waiter, "orders.pay"];

export const product: Product = {
  webRoot: path("../dist"),
  migrations: { name: "restaurant", dir: path("../migrations") },
  roles: { waiter, kitchen: ["kitchen.use"], cashier, manager: [...cashier, "orders.cancel", "kitchen.use"] },
  routes: (app, sql) => {
    setupRoutes(app, sql);
    orderRoutes(app, sql);
  },
};
