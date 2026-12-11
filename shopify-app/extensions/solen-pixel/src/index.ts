import { register } from "@shopify/web-pixels-extension";
import { createCollector } from "./collector";

register((api) => {
  createCollector(api);
});
