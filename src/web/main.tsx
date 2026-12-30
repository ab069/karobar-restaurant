import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/noto-nastaliq-urdu/arabic-400.css";
import "@fontsource/noto-nastaliq-urdu/arabic-700.css";
import "karobar-core/ui/styles.css";
import "./restaurant.css";
import {
  ActivityScreen, App, CustomersScreen, DrawerScreen, ReportsScreen, SalesScreen, StaffScreen, type Page,
} from "karobar-core/ui";
import { createRoot } from "react-dom/client";
import { KitchenScreen } from "./kitchen.tsx";
import { OrdersScreen } from "./orders.tsx";
import { MenuScreen, SettingsPage } from "./setup.tsx";
import { labels, urdu } from "./urdu.ts";

const pages: Page[] = [
  { id: "orders", label: "Orders", needs: "orders.read", screen: OrdersScreen },
  { id: "kitchen", label: "Kitchen", needs: "kitchen.use", screen: KitchenScreen },
  { id: "sales", label: "Sales", needs: "sales.read", screen: SalesScreen },
  { id: "customers", label: "Customers", needs: "customers.read", screen: CustomersScreen },
  { id: "menu", label: "Menu", needs: "items.write", screen: MenuScreen },
  { id: "drawer", label: "Drawer", needs: "shift.use", screen: DrawerScreen },
  { id: "reports", label: "Reports", needs: "reports.read", screen: ReportsScreen },
  { id: "activity", label: "Activity", needs: "audit.read", screen: ActivityScreen },
  { id: "staff", label: "Staff", needs: "staff.write", screen: StaffScreen },
  { id: "settings", label: "Settings", needs: "settings.write", screen: SettingsPage },
];

createRoot(document.getElementById("root")!).render(<App product="Karobar Restaurant" pages={pages} phrases={urdu} labels={labels} />);
