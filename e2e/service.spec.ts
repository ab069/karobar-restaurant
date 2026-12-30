import { expect, test, type Page } from "@playwright/test";
import { accessible, fitsPhone, send, shot, signIn, signOut } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page, "owner");
  for (const [code, name, role] of [["bilal", "Bilal", "waiter"], ["chef", "Chef Rashid", "kitchen"], ["sana", "Sana", "cashier"]]) {
    await send(page, "/staff", { code, name, role, secret: "246810" });
  }
  for (const [name, price, category, kitchen] of [["Chicken karahi, half", 145_000, "Main", true], ["Chicken karahi, full", 280_000, "Main", true], ["Daal mash", 48_000, "Main", true],
    ["Seekh kabab, 4 pieces", 72_000, "BBQ", true], ["Malai boti, 8 pieces", 95_000, "BBQ", true], ["Naan", 4_000, "Bread", true], ["Garlic naan", 9_000, "Bread", true], ["Mineral water 1.5L", 14_000, "Drinks", false], ["Mint margarita", 32_000, "Drinks", true]]) {
    await send(page, "/dishes", { name, price, category, kitchen, barcode: null, unit: "pc", cost: 0, taxRate: 0, reorderLevel: 0, trackStock: false });
  }
  for (const [area, count] of [["Family", 3], ["Hall", 8]] as const) {
    for (let n = 1; n <= count; n++) await send(page, "/tables", { name: `${area[0]}${n}`, area, seats: 4 });
  }
  await page.close();
});

const link = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name }).click();

test("a waiter takes an order, the kitchen cooks it, and the cashier splits the bill", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/401|404/.test(m.text())) problems.push(m.text()); });
  await page.setViewportSize({ width: 1024, height: 768 });

  await test.step("the waiter", async () => {
    await signIn(page, "bilal");
    await expect(page.getByRole("navigation").getByRole("link")).toHaveText(["Orders"]);
    await accessible(page);
    await page.getByRole("button", { name: /^H3/ }).click();
    await page.getByRole("button", { name: /karahi, full/ }).click();
    await page.getByRole("button", { name: /^Naan/ }).click();
    await page.getByRole("button", { name: "One more Naan" }).click();
    await page.getByRole("button", { name: /Mineral water/ }).click();
    await page.getByRole("button", { name: "Add a note" }).first().click();
    await page.getByLabel("Note for the kitchen").fill("Less spicy");
    await page.getByRole("button", { name: "Save" }).click();
    await accessible(page);
    await shot(page, "1-order");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByText("3 dishes have not gone to the kitchen")).toBeVisible();
    await page.getByRole("button", { name: "Stay here" }).click();
    await page.getByRole("button", { name: "Send to the kitchen" }).click();
    await expect(page.getByText("Cooking")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Take payment" })).toHaveCount(0);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("button", { name: /^H3/ })).toContainText("Rs 3,020");

    await page.getByRole("button", { name: "New delivery" }).click();
    await page.getByRole("button", { name: /Seekh kabab/ }).click();
    await page.getByRole("button", { name: "Send to the kitchen" }).click();
    await page.getByLabel("Address").fill("House 12, Street 4, F-8");
    await page.getByLabel("Name", { exact: true }).fill("Hina");
    await page.getByLabel("Delivery fee").fill("150");
    await accessible(page);
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Send to the kitchen" }).click();
    await expect(page.getByText("Cooking")).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("row", { name: /Hina/ })).toBeVisible();
    await signOut(page);
  });

  await test.step("the kitchen", async () => {
    await signIn(page, "chef");
    await expect(page.getByRole("heading", { name: /H3/ })).toBeVisible();
    await expect(page.getByText("Less spicy")).toBeVisible();
    await expect(page.getByText("Mineral water")).toHaveCount(0);
    await accessible(page);
    await page.getByRole("button", { name: /Naan/ }).click();
    await expect(page.getByRole("button", { name: /Naan/ })).toHaveAttribute("aria-pressed", "true");
    await shot(page, "2-kitchen");
    await page.getByRole("button", { name: "All ready" }).first().click();
    await expect(page.getByRole("heading", { name: /H3/ })).toHaveCount(0);
    await signOut(page);
  });

  await test.step("the cashier", async () => {
    await signIn(page, "sana");
    await expect(page.getByRole("button", { name: /^H3/ })).toContainText("Ready to serve");
    await accessible(page);
    await shot(page, "3-floor");
    await link(page, "Drawer");
    await page.getByLabel("Starting cash").fill("5000");
    await page.getByRole("button", { name: "Open drawer" }).click();
    await expect(page.getByRole("button", { name: "Close drawer" })).toBeVisible();
    await link(page, "Orders");
    await page.getByRole("button", { name: /^H3/ }).click();
    await page.getByRole("button", { name: "Served: 2 ready" }).click();
    await page.getByRole("button", { name: "Take payment" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/karahi/).uncheck();
    await expect(dialog.locator(".grand")).toContainText("Rs 220");
    await accessible(page);
    await shot(page, "4-split");
    await dialog.getByRole("button", { name: "Take payment" }).click();
    await dialog.getByLabel("Cash received").fill("500");
    await dialog.getByRole("button", { name: "Finish sale" }).click();
    await expect(dialog).toContainText("Give change Rs 280");
    await expect(dialog).toContainText("H3, #1");
    await page.keyboard.press("Escape");
    await expect(page.locator(".order .total")).toContainText("Rs 2,800");
    await page.getByRole("button", { name: "Take payment" }).click();
    await dialog.getByRole("button", { name: "Take payment" }).click();
    await dialog.getByRole("button", { name: "Finish sale" }).click();
    await expect(dialog).toContainText("Payment taken");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^H3/ })).toContainText("4 seats");
  });
  expect(problems).toEqual([]);
});

test("a dish sent just before the network drops reaches the kitchen once", async ({ page, context }) => {
  await signIn(page, "bilal");
  await page.getByRole("button", { name: /^H1/ }).click();
  await page.getByRole("button", { name: /Daal mash/ }).click();
  await context.route("**/api/orders", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await page.getByRole("button", { name: "Send to the kitchen" }).click();
  await expect(page.getByText("Cooking")).toHaveCount(1);
  await expect(page.getByText("Not sent yet")).toHaveCount(0);
});

test("a dish tapped again while the order is being sent is not lost", async ({ page, context }) => {
  await signIn(page, "bilal");
  await page.getByRole("button", { name: /^H5/ }).click();
  await page.getByRole("button", { name: /Daal mash/ }).click();
  let release = () => {};
  const held = new Promise<void>((go) => { release = go; });
  await context.route("**/api/orders", async (route) => { const answer = await route.fetch(); await held; await route.fulfill({ response: answer }); }, { times: 1 });
  await page.getByRole("button", { name: "Send to the kitchen" }).click();
  await page.getByRole("button", { name: "One more Daal mash" }).click();
  release();
  await expect(page.getByText("Cooking")).toHaveCount(1);
  await expect(page.getByText("Not sent yet")).toBeVisible();
  await page.getByRole("button", { name: "Send to the kitchen" }).click();
  await expect(page.getByText("Cooking")).toHaveCount(2);
});

test("the owner sets up tables, service and the menu", async ({ page }) => {
  await signIn(page, "owner");
  await link(page, "Settings");
  await page.getByLabel("Service charge, %").fill("5");
  await page.getByRole("button", { name: "Save service charge" }).click();
  await page.getByRole("button", { name: "Add table" }).click();
  await page.getByRole("dialog").getByLabel("Name or number").fill("G1");
  await page.getByRole("dialog").getByLabel("Area").fill("Garden");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("G1")).toBeVisible();
  await accessible(page);
  await link(page, "Menu");
  await page.getByRole("button", { name: "Mineral water 1.5L", exact: true }).click();
  await expect(page.getByLabel("The kitchen makes this")).not.toBeChecked();
  await accessible(page);
  await page.keyboard.press("Escape");
  await link(page, "Orders");
  await page.getByRole("button", { name: /^H1/ }).click();
  await page.getByRole("button", { name: "Cancel dishes" }).click();
  await page.getByRole("dialog").getByLabel(/Daal/).check();
  await page.getByLabel("Reason").fill("Ran out");
  await accessible(page);
  await page.getByRole("button", { name: "Cancel these dishes" }).click();
  await link(page, "Activity");
  await expect(page.getByRole("row", { name: /Cancelled a dish/ })).toContainText("Ran out");
});

test("works in Urdu on a waiter's phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "bilal");
  await page.getByRole("button", { name: "اردو" }).click();
  await shot(page, "5-urdu-floor");
  await accessible(page);
  await page.getByRole("button", { name: /^H2/ }).click();
  await page.getByRole("button", { name: /Garlic naan/ }).click();
  await accessible(page);
  await shot(page, "6-urdu-order");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("fits a phone on every page, in both languages", async ({ page }) => {
  await signIn(page, "owner");
  await fitsPhone(page);
  await page.getByRole("button", { name: "اردو" }).click();
  await fitsPhone(page);
});
