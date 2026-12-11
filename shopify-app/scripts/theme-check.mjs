// Runs Shopify's theme-check on the theme app extension and fails on any error.
import { themeCheckRun } from "@shopify/theme-check-node";
import { resolve } from "node:path";

const root = resolve("extensions/solen-theme");
const { offenses, theme } = await themeCheckRun(root, resolve("theme-check.yml"), () => undefined);
for (const o of offenses) {
  const where = o.uri.replace(`file://${root}/`, "");
  console.log(`${o.severity === 0 ? "error" : o.severity === 1 ? "warning" : "info"}  ${where}:${o.start?.line ?? 0}  ${o.check}  ${o.message}`);
}
console.log(`theme-check: ${theme.length} files, ${offenses.length} offenses`);
if (offenses.some((o) => o.severity === 0)) process.exit(1);
