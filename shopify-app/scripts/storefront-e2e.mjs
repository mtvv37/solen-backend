// Real-browser check of the BUILT runtime (the exact code inlined in blocks/solen.liquid):
// a Dawn-like product page served over HTTP, Shopify's consent and analytics APIs faked.
// Usage: npm run build:runtime && node scripts/storefront-e2e.mjs   (needs `playwright` + Chromium)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

// CommonJS resolution, so a globally installed Playwright is found too.
const { chromium } = createRequire(import.meta.url)("playwright");

const block = await readFile(new URL("../extensions/solen-theme/blocks/solen.liquid", import.meta.url), "utf8");
const runtime = block.slice(block.indexOf("{% raw %}") + 9, block.indexOf("{% endraw %}"));

const config = {
  v: 1,
  rev: 12,
  x: [
    {
      id: "cexp0001",
      salt: "s1",
      pg: "product",
      tr: 100,
      arms: [
        { k: "control", w: 50, o: [] },
        { k: "b", w: 50, o: [{ t: "text", s: 'form[action*="/cart/add"] button[type="submit"]', v: "Je le veux" }, { t: "insert", s: 'form[action*="/cart/add"]', p: "after", v: "Expédié sous 24 h", k: "note" }] },
      ],
    },
  ],
  r: [{ id: "croll001", salt: "r1", pg: "product", hb: 0, o: [{ t: "hide", s: ".trust-wall" }] }],
};

// consent: "granted" (API ready at once), "late" (API loads after 300ms), "denied".
function page(consent) {
  const shopify = `
    window.__published = [];
    // Like Shopify's, this publish only works when called on its object.
    const analytics = { publish(n, d) { if (this !== analytics) throw new Error("unbound publish"); window.__published.push({ n, d }); } };
    window.Shopify = { analytics };
    const api = { analyticsProcessingAllowed: () => ${consent !== "denied"} };
    ${consent === "late" ? "window.Shopify.loadFeatures = (f, cb) => setTimeout(() => { window.Shopify.customerPrivacy = api; cb(); }, 300);" : "window.Shopify.customerPrivacy = api;"}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
    <script>${shopify}</script>
    <script id="solen-data" type="application/json">${JSON.stringify({ cfg: config, t: "product", c: "FR", r: "/", pv: "/preview.js" })}</script>
    <script>performance.mark("solen-start");</script>
    <script>${runtime}</script>
    <script>performance.mark("solen-end");</script>
  </head><body>
    <h1 class="product__title">Sweat</h1>
    <product-form class="product-form"><form method="post" action="/cart/add">
      <button type="submit" name="add"><span>Ajouter au panier</span><div class="loading__spinner hidden"></div></button>
    </form></product-form>
    <div class="trust-wall">Paiement sécurisé</div>
    <script>
      // The theme re-renders the buy button when a variant is picked (section rendering).
      setTimeout(() => { document.querySelector("form").innerHTML = '<button type="submit" name="add"><span>Ajouter au panier</span></button>'; }, 600);
    </script>
  </body></html>`;
}

const server = createServer((req, res) => {
  const consent = new URL(req.url, "http://x").searchParams.get("consent") || "granted";
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(page(consent));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/products/sweat`;

const browser = await chromium.launch();
const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "ok  " : "FAIL"} ${msg}`);
};

async function visit(context, consent) {
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}?consent=${consent}`);
  await p.waitForTimeout(1200);
  const state = await p.evaluate(() => ({
    solen: window.__solen ? { vid: window.__solen.vid, exposures: window.__solen.exposures } : null,
    published: window.__published,
    button: document.querySelector("button[name=add]").textContent,
    note: document.querySelector(".solen-note")?.textContent ?? null,
    trustHidden: getComputedStyle(document.querySelector(".trust-wall")).display === "none",
    waiting: [...document.documentElement.classList].filter((c) => c.startsWith("solen-wait")),
    cookie: document.cookie,
    cost: performance.measure("solen", "solen-start", "solen-end").duration,
  }));
  await p.close();
  return { ...state, errors };
}

// 1. Consent granted at once: variant applied, rollout applied, exposures published.
const ctx = await browser.newContext();
const a = await visit(ctx, "granted");
check(a.errors.length === 0, `no page errors (${a.errors.join("; ")})`);
check(a.solen && /^[a-z0-9]{8,40}$/.test(a.solen.vid), "visitor id created");
check(a.cookie.includes(`_solen_vid=${a.solen?.vid}`), "first-party cookie set");
const arm = a.solen?.exposures.find((x) => x.s === "cexp0001")?.a;
check(arm === "control" || arm === "b", `assigned to an arm (${arm})`);
check(a.button === (arm === "b" ? "Je le veux" : "Ajouter au panier"), `button text matches the arm after a theme re-render ("${a.button}")`);
check((a.note !== null) === (arm === "b"), "insert applied only for the variant");
check(a.trustHidden, "rollout applied (hb 0)");
check(a.waiting.length === 0, "anti-flicker released");
check(a.published.filter((e) => e.n === "solen:exposure").length === 2, "two exposures published (experiment + rollout)");
check(a.cost < 20, `inline runtime cost ${a.cost.toFixed(2)} ms`);

// 2. Same browser again: sticky assignment.
const b = await visit(ctx, "granted");
console.log(`     (warm page: ${b.cost.toFixed(2)} ms)`);
check(b.solen?.vid === a.solen?.vid && b.solen?.exposures.find((x) => x.s === "cexp0001")?.a === arm, "same visitor, same arm on the next page");
await ctx.close();

// 3. Consent API loads late: applied once the answer arrives (within the anti-flicker window).
const ctxLate = await browser.newContext();
const c = await visit(ctxLate, "late");
check(c.solen !== null && c.waiting.length === 0, "late consent: applied, anti-flicker released");
await ctxLate.close();

// 4. Consent denied: nothing applied, nothing stored, nothing published.
const ctxNo = await browser.newContext();
const d = await visit(ctxNo, "denied");
console.log(`     (consent denied: ${d.cost.toFixed(2)} ms)`);
check(d.solen === null && !d.cookie.includes("_solen_vid") && d.published.length === 0, "denied: no id, no exposure");
check(d.button === "Ajouter au panier" && !d.trustHidden && d.note === null, "denied: the page is untouched");
await ctxNo.close();

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} check(s) failed` : "\nall storefront checks passed");
process.exit(failures.length ? 1 : 0);
