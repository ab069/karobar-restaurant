import { serveForBrowser } from "karobar-core/testing";
import { product } from "../src/product.ts";

export default () => serveForBrowser(product, { code: "owner", name: "Ayesha" }, 4312);
