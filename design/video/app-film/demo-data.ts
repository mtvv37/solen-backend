// Fictional store data for the app film, run through the REAL Solen code: the leak on screen is the
// one findLeaks() reports, and the winner appears when decide() calls it, not before.
// Run from shopify-app/: npx vite-node ../design/video/app-film/demo-data.ts
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { breakdown, findLeaks, type FunnelRow } from "../../../shopify-app/app/lib/insights";
import { decide, winnerLambda } from "../../../shopify-app/app/lib/decision";
import { evidence, mulberry32 } from "../../../shopify-app/app/lib/stats";

const row = (device: string, visitors: number, productViewers: number, carts: number, checkouts: number, buyers: number): FunnelRow =>
  ({ device, source: null, visitorType: null, visitors, productViewers, carts, checkouts, buyers, revenueCents: 0 });
// 30 days. Mobile product viewers match the test below: about 129 a day, 1,800 in 14 days.
const rows = [row("desktop", 4120, 2390, 325, 176, 111), row("mobile", 6330, 3860, 301, 154, 92)];
const leaks = findLeaks(rows);
if (leaks.length !== 1 || leaks[0].value !== "mobile" || leaks[0].step !== "product_to_cart") throw Error("unexpected leaks " + JSON.stringify(leaks));
const rates = Object.fromEntries(breakdown(rows, "device").map((g) => [g.value, g.stats.rates]));

const settings = { confidence: 0.95, minVisitors: 400, minConversions: 20, minDays: 7, maxDays: 28 }; // app defaults
const N = 900, DAYS = 14, pA = 0.078, pB = 0.118;
const target = winnerLambda(settings.confidence, 1);
let found: unknown = null;
for (let seed = 1; seed < 6000 && !found; seed++) {
  const rng = mulberry32(seed);
  const a = Array.from({ length: N }, () => (rng() < pA ? 1 : 0));
  const b = Array.from({ length: N }, () => (rng() < pB ? 1 : 0));
  let ca = 0, cb = 0, first = -1;
  const proof: number[] = [];
  for (let n = 1; n <= N; n++) {
    ca += a[n - 1]; cb += b[n - 1];
    if (n % 10) continue;
    const A = { key: "control", visitors: n, conversions: ca }, B = { key: "b", visitors: n, conversions: cb };
    const e = evidence(A, B);
    proof.push(e.logOddsRatio > 0 ? Math.max(0, Math.min(1, Math.log(Math.max(1, e.lambda)) / Math.log(target))) : 0);
    // decide() draws 20,000 samples: only call it when the evidence could be enough.
    if (first < 0 && e.lambda >= target && e.logOddsRatio > 0 && n >= settings.minVisitors) {
      const d = decide({ arms: [A, B], weights: { control: 0.5, b: 0.5 }, control: "control", days: (DAYS * n) / N, settings });
      if (d.kind === "winner") first = n;
    }
  }
  if (first === N) found = { seed, visitors: N, days: DAYS, carts: [ca, cb], a: a.join(""), b: b.join(""), proof: proof.map((x) => +x.toFixed(3)) };
}
if (!found) throw Error("no seed");
const out = fileURLToPath(new URL("./assets/data.json", import.meta.url));
writeFileSync(out, JSON.stringify({ rates, leak: leaks[0], test: found }, null, 1) + "\n");
console.log(JSON.stringify({ rates, leak: leaks[0], test: { ...(found as object), a: "…", b: "…" } }));
