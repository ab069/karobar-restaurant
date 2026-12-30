import { missingUrdu } from "karobar-core/testing";
import { expect, it } from "vitest";
import { labels, urdu } from "../src/web/urdu.ts";

it("has Urdu for every phrase on screen", () => {
  expect(missingUrdu([...["main", "orders", "kitchen", "setup"].map((f) => `src/web/${f}.tsx`), "src/orders.ts", "src/setup.ts"], urdu)).toEqual([]);
  expect(Object.keys(labels).filter((key) => !urdu[key])).toEqual([]);
});
