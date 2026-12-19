import { afterAll, beforeEach, describe, expect, it } from "vitest";
import db from "../app/db.server";
import { parseExperimentInput, type ExperimentInput } from "../app/lib/experiment-input";
import { compileRuntimeConfig } from "../app/lib/compile";
import { clampTime, forgetScopes, ingest, parseCollectBody, utcDay, type CollectEvent } from "../app/services/collect.server";
import { createExperiment, LifecycleError, transitionExperiment, transitionRollout } from "../app/services/experiments.server";
import { evaluateShop, purgeOldData } from "../app/services/evaluate.server";
import { estimateInputs, funnelRows, topProducts } from "../app/services/insights.server";
import { setUpShop } from "../app/services/install.server";
import { previewUrl, signPreview, verifyPreview } from "../app/services/preview.server";
import { publishRuntimeConfig } from "../app/services/publish.server";
import { armCounts } from "../app/services/results.server";
import { deleteShopData, ensureShop, forgetWriteKeys, setPaused, shopIdForWriteKey, validateSettings } from "../app/services/shops.server";
import { planSelectionUrl, hasActivePlan } from "../app/services/billing.server";
import { normalizeTopic } from "../app/lib/topics";
import { fakeAdmin, hasDb, resetDb } from "./helpers";

const SHOP = "solen-test.myshopify.com";
const DAY = 86_400_000;

function input(overrides: Partial<ExperimentInput> = {}): ExperimentInput {
  const r = parseExperimentInput({
    name: "Bouton plus direct",
    hypothesis: "Un libellé plus direct fera ajouter au panier plus souvent sur mobile.",
    pageType: "product",
    traffic: 100,
    metric: "order",
    segment: { device: ["mobile"] },
    variants: [
      { name: "Original", weight: 50 },
      { name: "Je le veux", weight: 50, ops: [{ t: "text", s: 'form[action*="/cart/add"] button[type="submit"]', v: "Je le veux" }] },
    ],
  });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return { ...r.value, ...overrides };
}

describe("pure server helpers", () => {
  it("parses collect bodies and drops invalid events one by one", () => {
    const body = JSON.stringify({
      k: "k".repeat(32),
      e: [
        { n: "pv", t: 1, v: "abcdefgh12", pt: "product", d: "mobile", s: "paid", nv: 1 },
        { n: "pv", t: 1, v: "BAD ID", pt: "product", d: "mobile", s: "paid", nv: 1 },
        { n: "x", t: 1, v: "abcdefgh12", s: "<script>", k: "x", a: "b" },
        { n: "co", t: 1, c: "client-1", oid: "o1", val: 10.5, cur: "EUR", pids: ["p1"] },
        { n: "nope" },
      ],
    });
    const r = parseCollectBody(body)!;
    expect(r.key).toBe("k".repeat(32));
    expect(r.events.map((e) => e.n)).toEqual(["pv", "co"]);
    expect(r.dropped).toBe(3);
    expect(parseCollectBody("not json")).toBeNull();
    expect(parseCollectBody(JSON.stringify({ k: "short", e: [] }))).toBeNull();
  });

  it("clamps client clocks and computes UTC days", () => {
    const now = Date.UTC(2026, 11, 11, 12);
    expect(clampTime(now - 3600_000, now)).toBe(now - 3600_000);
    expect(clampTime(now - 3 * DAY, now)).toBe(now);
    expect(utcDay(Date.UTC(2026, 11, 11, 23, 59)).toISOString()).toBe("2026-12-11T00:00:00.000Z");
  });

  it("validates the experiment form", () => {
    const bad = parseExperimentInput({ name: "x", hypothesis: "short", pageType: "nope", traffic: 0, variants: [{}] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors)).toEqual(expect.arrayContaining(["name", "hypothesis", "pageType", "traffic", "variants"]));
    const noChange = parseExperimentInput({ name: "Test", hypothesis: "Une hypothèse assez longue.", pageType: "product", traffic: 50, variants: [{}, { ops: [] }] });
    expect(noChange.ok).toBe(false);
    const all = parseExperimentInput({ ...input(), segment: { device: ["mobile", "desktop"], country: "fr, be" }, variants: input().variants });
    expect(all.ok && all.value.segment).toEqual({ country: ["FR", "BE"] });
  });

  it("validates settings", () => {
    expect(validateSettings({ autonomy: "autopilot", confidence: "0.95", minVisitors: "400", minConversions: "20", minDays: "7", maxDays: "28", holdbackPercent: "5", retentionDays: "90", protectedSelectors: ".a\n.b" }).ok).toBe(true);
    const bad = validateSettings({ autonomy: "yolo", confidence: "0.5", minVisitors: "1", minConversions: "20", minDays: "3", maxDays: "2", holdbackPercent: "50", retentionDays: "90" });
    expect(bad.ok).toBe(false);
  });

  it("signs preview tokens that expire and cannot be tampered with", () => {
    const now = Date.now();
    const t = signPreview({ shop: SHOP, e: "exp1", a: "b" }, "secret", 60, now);
    expect(verifyPreview(t, "secret", now)).toMatchObject({ shop: SHOP, e: "exp1", a: "b" });
    expect(verifyPreview(t, "other", now)).toBeNull();
    expect(verifyPreview(t, "secret", now + 61_000)).toBeNull();
    const [payload, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ shop: SHOP, e: "exp2", a: "b", x: 9e9 })).toString("base64url");
    expect(verifyPreview(`${forged}.${mac}`, "secret", now)).toBeNull();
    expect(verifyPreview(`${payload}`, "secret", now)).toBeNull();
    expect(previewUrl(SHOP, "/products/hoodie", "tok")).toBe(`https://${SHOP}/products/hoodie?solen_preview=tok`);
    expect(previewUrl(SHOP, "hoodie", "tok")).toBe(`https://${SHOP}/?solen_preview=tok`);
  });

  it("compiles only what is live", () => {
    const cfg = compileRuntimeConfig({
      paused: false,
      rev: 3,
      experiments: [
        { id: "e1", status: "running", salt: "s1", pageType: "product", pathFilter: null, segment: {}, traffic: 100, variants: [{ key: "b", weight: 50, ops: [{ t: "hide", s: ".x" }] }, { key: "control", weight: 50, ops: [{ t: "hide", s: ".y" }] }] },
        { id: "e2", status: "draft", salt: "s2", pageType: "product", pathFilter: null, segment: {}, traffic: 100, variants: [] },
      ],
      rollouts: [
        { id: "r1", status: "active", salt: "s3", pageType: "cart", pathFilter: "/cart", segment: { device: ["mobile"] }, holdback: 5, ops: [{ t: "hide", s: ".z" }, { t: "evil" }] },
        { id: "r2", status: "pending", salt: "s4", pageType: "cart", pathFilter: null, segment: {}, holdback: 5, ops: [] },
      ],
    });
    expect(cfg.x).toHaveLength(1);
    expect(cfg.x[0].arms.map((a) => a.k)).toEqual(["control", "b"]);
    expect(cfg.x[0].arms[0].o).toEqual([]); // control never changes the page
    expect(cfg.r).toEqual([{ id: "r1", salt: "s3", pg: "cart", path: "/cart", seg: { device: ["mobile"] }, hb: 5, o: [] }]);
    expect(compileRuntimeConfig({ paused: true, rev: 4, experiments: [], rollouts: [] })).toEqual({ v: 1, rev: 4, paused: true, x: [], r: [] });
  });

  it("builds the managed pricing URL and normalizes webhook topics", () => {
    expect(planSelectionUrl("my-store.myshopify.com", "solen")).toBe("https://admin.shopify.com/store/my-store/charges/solen/pricing_plans");
    expect(normalizeTopic("customers/data_request")).toBe("CUSTOMERS_DATA_REQUEST");
    expect(normalizeTopic("SHOP_REDACT")).toBe("SHOP_REDACT");
  });
});

describe.skipIf(!hasDb)("with PostgreSQL", () => {
  beforeEach(async () => {
    await resetDb();
    forgetWriteKeys();
    forgetScopes();
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it("sets up a shop on install: write key, pixel, empty runtime config", async () => {
    const fake = fakeAdmin();
    const res = await setUpShop(SHOP, fake.admin, "https://app.example.com/");
    expect(res).toEqual({ pixel: true, published: true, errors: [] });
    const shop = await db.shop.findUniqueOrThrow({ where: { id: SHOP } });
    expect(shop.writeKey.length).toBeGreaterThanOrEqual(32);
    expect(shop.pixelId).toBe("gid://shopify/WebPixel/1");
    expect(shop.appInstallationId).toBe("gid://shopify/AppInstallation/42");
    const create = fake.calls.find((c) => c.query.includes("webPixelCreate"))!;
    expect(JSON.parse((create.variables!.webPixel as { settings: string }).settings)).toEqual({ writeKey: shop.writeKey, endpoint: "https://app.example.com/collect" });
    expect(fake.lastConfig()).toEqual({ v: 1, rev: 1, x: [], r: [] });
    expect(await shopIdForWriteKey(shop.writeKey)).toBe(SHOP);
    expect(await shopIdForWriteKey("unknown-key-unknown-key")).toBeNull();
    // Reinstall: the pixel is updated, not duplicated.
    const again = fakeAdmin({ pixelExists: true });
    await setUpShop(SHOP, again.admin, "https://app.example.com");
    expect(again.calls.some((c) => c.query.includes("webPixelUpdate"))).toBe(true);
  });

  it("runs the experiment lifecycle with its guardrails", async () => {
    await ensureShop(SHOP);
    const fake = fakeAdmin();
    const exp = await createExperiment(SHOP, input());
    expect(exp.risk).toBe("standard");
    expect(await transitionExperiment(SHOP, exp.id, "start")).toBe(true);
    await publishRuntimeConfig(fake.admin, SHOP);
    const cfg = fake.lastConfig();
    expect(cfg.x).toHaveLength(1);
    expect(cfg.x[0]).toMatchObject({ id: exp.id, pg: "product", seg: { device: ["mobile"] }, tr: 100 });

    // One running test per page type.
    const other = await createExperiment(SHOP, input({ name: "Autre test" }));
    await expect(transitionExperiment(SHOP, other.id, "start")).rejects.toThrow("page_busy");

    // Sensitive changes need an explicit human confirmation.
    const promo = await createExperiment(SHOP, input({
      name: "Promo",
      pageType: "cart",
      variants: [
        { key: "control", name: "Original", weight: 50, ops: [] },
        { key: "b", name: "Livraison", weight: 50, ops: [{ t: "insert", s: ".cart__footer", p: "before", v: "Livraison offerte dès 50 €" }] },
      ],
    }));
    expect(promo.risk).toBe("sensitive");
    await expect(transitionExperiment(SHOP, promo.id, "start")).rejects.toThrow("sensitive_needs_confirmation");
    await expect(transitionExperiment(SHOP, promo.id, "start", { actor: "solen", confirmSensitive: true })).rejects.toThrow("sensitive_needs_human");
    await transitionExperiment(SHOP, promo.id, "start", { confirmSensitive: true, approver: "owner@example.com" });
    expect((await db.experiment.findUniqueOrThrow({ where: { id: promo.id } })).approvedBy).toBe("owner@example.com");

    // Kill switch: config publishes "paused", new starts are refused.
    await setPaused(SHOP, true);
    await publishRuntimeConfig(fake.admin, SHOP);
    expect(fake.lastConfig()).toMatchObject({ paused: true, x: [], r: [] });
    await transitionExperiment(SHOP, exp.id, "pause");
    await expect(transitionExperiment(SHOP, exp.id, "resume")).rejects.toThrow("kill_switch_on");
    await setPaused(SHOP, false);
    await transitionExperiment(SHOP, exp.id, "resume");
    await transitionExperiment(SHOP, exp.id, "stop");
    await expect(transitionExperiment(SHOP, exp.id, "resume")).rejects.toBeInstanceOf(LifecycleError);
    const actions = (await db.auditLog.findMany({ where: { shopId: SHOP }, orderBy: { at: "asc" } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["experiment.created", "experiment.started", "kill_switch.on", "experiment.paused", "experiment.resumed", "experiment.stopped"]));
  });

  it("ingests events: sticky exposures, attribution after exposure only, no double counting", async () => {
    await ensureShop(SHOP);
    const exp = await createExperiment(SHOP, input());
    await transitionExperiment(SHOP, exp.id, "start");
    const t0 = Date.now() - 3600_000;
    const ev = (e: Partial<CollectEvent> & { n: CollectEvent["n"] }, dt: number) => ({ ...e, t: t0 + dt }) as CollectEvent;
    await ingest(SHOP, [
      ev({ n: "pv", v: "visitor0001", c: "client-1", pt: "product", d: "mobile", s: "paid", nv: 1 }, 0),
      ev({ n: "pr", v: "visitor0001", pid: "p1", ti: "Hoodie" }, 1),
      ev({ n: "atc", v: "visitor0001", pid: "p1", q: 1, val: 49, cur: "EUR" }, 2), // before exposure: not attributed
      ev({ n: "x", v: "visitor0001", s: exp.id, k: "x", a: "b", g: { d: "mobile", n: "new", s: "paid", c: "FR" } }, 3),
      ev({ n: "x", v: "visitor0001", s: exp.id, k: "x", a: "control", g: {} }, 4), // later conflicting exposure: ignored
      ev({ n: "x", v: "visitor0002", s: exp.id, k: "x", a: "nope", g: {} }, 5), // unknown arm: ignored
      ev({ n: "x", v: "visitor0003", s: "unknownscope1", k: "x", a: "b", g: {} }, 6), // unknown scope: ignored
      ev({ n: "co", c: "client-1", oid: "order-1", val: 49, cur: "EUR", pids: ["p1"] }, 10), // no cookie: alias resolves
      ev({ n: "co", c: "client-1", oid: "order-1", val: 49, cur: "EUR", pids: ["p1"] }, 11), // replay: ignored
    ], t0 + 20);
    const allocs = await db.allocation.findMany({ where: { scopeId: exp.id } });
    expect(allocs).toHaveLength(1);
    expect(allocs[0]).toMatchObject({ visitorId: "visitor0001", arm: "b", device: "mobile", country: "FR", orders: 1, revenueCents: 4900, addToCartAt: null });
    expect(allocs[0].convertedAt).not.toBeNull();
    const counts = await armCounts(exp.id, "order", ["control", "b"]);
    expect(counts).toEqual([
      { key: "control", visitors: 0, conversions: 0, orders: 0, revenueCents: 0 },
      { key: "b", visitors: 1, conversions: 1, orders: 1, revenueCents: 4900 },
    ]);
    // A product view that lands before the page view must not leave the segment empty.
    await ingest(SHOP, [
      ev({ n: "pr", v: "visitor0004", pid: "p2" }, 30),
      ev({ n: "pv", v: "visitor0004", pt: "product", d: "desktop", s: "search", nv: 0 }, 31),
      ev({ n: "pv", v: "visitor0004", pt: "product", d: "mobile", s: "direct", nv: 1 }, 32),
    ], t0 + 40);
    const late = await db.visitorDay.findFirstOrThrow({ where: { visitorId: "visitor0004" } });
    expect(late).toMatchObject({ device: "desktop", source: "search", visitorType: "returning", pageViews: 2, viewedProduct: true });
    await db.visitorDay.deleteMany({ where: { visitorId: "visitor0004" } });
    await db.productDay.deleteMany({ where: { productId: "p2" } });
    const rows = await funnelRows(SHOP, 7);
    expect(rows).toEqual([{ device: "mobile", source: "paid", visitorType: "new", visitors: 1, productViewers: 1, carts: 1, checkouts: 0, buyers: 1, revenueCents: 4900 }]);
    const products = await topProducts(SHOP, 7);
    expect(products[0]).toMatchObject({ productId: "p1", title: "Hoodie", views: 1, carts: 1, purchases: 1 });
  });

  it("records when the last event arrived, at most once a minute", async () => {
    await ensureShop(SHOP);
    const t0 = Date.UTC(2026, 11, 19, 10, 0, 0);
    const pv = (v: string, t: number) => ({ n: "pv", v, pt: "product", d: "mobile", s: "direct", nv: 1, t }) as CollectEvent;
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).lastEventAt).toBeNull();
    await ingest(SHOP, [], t0);
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).lastEventAt).toBeNull();
    await ingest(SHOP, [pv("visitor0101", t0)], t0);
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).lastEventAt).toEqual(new Date(t0));
    await ingest(SHOP, [pv("visitor0102", t0 + 30_000)], t0 + 30_000);
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).lastEventAt).toEqual(new Date(t0));
    await ingest(SHOP, [pv("visitor0103", t0 + 61_000)], t0 + 61_000);
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).lastEventAt).toEqual(new Date(t0 + 61_000));
  });

  it("gives the test form the last 30 days of funnel rows, without revenue, and the shop's durations", async () => {
    await ensureShop(SHOP);
    await db.shop.update({ where: { id: SHOP }, data: { minDays: 10, maxDays: 42 } });
    const today = new Date(utcDay(Date.now()));
    const old = new Date(today.getTime() - 40 * DAY);
    await db.visitorDay.createMany({
      data: [
        { shopId: SHOP, day: today, visitorId: "est000001", device: "mobile", source: "social", visitorType: "new", viewedProduct: true, addedToCart: true, purchased: true, revenueCents: 4900 },
        { shopId: SHOP, day: today, visitorId: "est000002", device: "mobile", source: "social", visitorType: "new", viewedProduct: true },
        { shopId: SHOP, day: old, visitorId: "est000003", device: "desktop", source: "direct", visitorType: "new", viewedProduct: true },
      ],
    });
    const inputs = await estimateInputs(SHOP);
    expect(inputs).toMatchObject({ days: 30, minDays: 10, maxDays: 42 });
    expect(inputs.rows).toEqual([{ device: "mobile", source: "social", visitorType: "new", visitors: 2, productViewers: 2, carts: 1, checkouts: 0, buyers: 1, revenueCents: 0 }]);
  });

  async function seedArms(scopeId: string, kind: "x" | "r", arms: Array<{ arm: string; visitors: number; conversions: number }>, firstSeenAt: Date) {
    const rows = arms.flatMap(({ arm, visitors, conversions }) =>
      Array.from({ length: visitors }, (_, i) => ({
        scopeId,
        visitorId: `${arm}${i.toString(36).padStart(6, "0")}xx`,
        shopId: SHOP,
        kind,
        arm,
        firstSeenAt,
        convertedAt: i < conversions ? firstSeenAt : null,
      })),
    );
    await db.allocation.createMany({ data: rows });
  }

  it("validation mode: ends a winning test and proposes the rollout, without shipping it", async () => {
    await ensureShop(SHOP);
    const exp = await createExperiment(SHOP, input());
    const started = new Date(Date.now() - 10 * DAY);
    await transitionExperiment(SHOP, exp.id, "start", { now: started });
    await seedArms(exp.id, "x", [{ arm: "control", visitors: 3000, conversions: 90 }, { arm: "b", visitors: 3000, conversions: 135 }], started);
    const fake = fakeAdmin();
    const report = await evaluateShop(SHOP, { admin: fake.admin });
    expect(report.actions[0]).toBe(`winner:${exp.id}`);
    const done = await db.experiment.findUniqueOrThrow({ where: { id: exp.id } });
    expect(done).toMatchObject({ status: "completed", outcome: "winner", winner: "b" });
    const ro = await db.rollout.findFirstOrThrow({ where: { experimentId: exp.id } });
    expect(ro).toMatchObject({ status: "pending", variantKey: "b", holdback: 5, segment: {} });
    expect(fake.lastConfig().x).toEqual([]); // the test stopped, nothing shipped yet
    // The merchant approves: the change goes to every visitor, with a 5% holdback.
    await transitionRollout(SHOP, ro.id, "activate");
    await publishRuntimeConfig(fake.admin, SHOP);
    expect(fake.lastConfig().r).toEqual([expect.objectContaining({ id: ro.id, pg: "product", hb: 5 })]);
    expect(fake.lastConfig().r[0].seg).toBeUndefined();
  });

  it("ends a test that is still short of visitors at the maximum duration, and frees the page", async () => {
    await ensureShop(SHOP);
    const exp = await createExperiment(SHOP, input());
    const started = new Date(Date.now() - 29 * DAY);
    await transitionExperiment(SHOP, exp.id, "start", { now: started });
    await seedArms(exp.id, "x", [{ arm: "control", visitors: 120, conversions: 3 }, { arm: "b", visitors: 115, conversions: 4 }], started);
    const fake = fakeAdmin();
    const report = await evaluateShop(SHOP, { admin: fake.admin });
    expect(report.actions).toEqual([`not_enough_traffic:${exp.id}`]);
    const done = await db.experiment.findUniqueOrThrow({ where: { id: exp.id } });
    expect(done).toMatchObject({ status: "completed", outcome: "not_enough_traffic", winner: null });
    expect(await db.rollout.count({ where: { experimentId: exp.id } })).toBe(0);
    expect(await db.auditLog.count({ where: { shopId: SHOP, action: "experiment.completed_not_enough_traffic" } })).toBe(1);
    expect(fake.lastConfig().x).toEqual([]);
  });

  it("autopilot: ships standard winners, starts the queue, stops harmful variants, reverts harmful rollouts", async () => {
    await ensureShop(SHOP);
    await db.shop.update({ where: { id: SHOP }, data: { autonomy: "autopilot" } });
    const started = new Date(Date.now() - 10 * DAY);

    const winner = await createExperiment(SHOP, input());
    await transitionExperiment(SHOP, winner.id, "start", { now: started });
    await seedArms(winner.id, "x", [{ arm: "control", visitors: 3000, conversions: 90 }, { arm: "b", visitors: 3000, conversions: 135 }], started);

    const harmful = await createExperiment(SHOP, input({ name: "Collection", pageType: "collection" }));
    await transitionExperiment(SHOP, harmful.id, "start", { now: started });
    await seedArms(harmful.id, "x", [{ arm: "control", visitors: 1500, conversions: 75 }, { arm: "b", visitors: 1500, conversions: 25 }], started);

    const queued = await createExperiment(SHOP, input({ name: "Suivant" }));
    await transitionExperiment(SHOP, queued.id, "queue");

    const fake = fakeAdmin();
    const report = await evaluateShop(SHOP, { admin: fake.admin });
    expect(report.actions).toEqual(expect.arrayContaining([`winner:${winner.id}`, `harmful:${harmful.id}`, `auto_started:${queued.id}`]));
    expect(report.published).toBe(true);
    const ro = await db.rollout.findFirstOrThrow({ where: { experimentId: winner.id } });
    expect(ro.status).toBe("active");
    expect((await db.experiment.findUniqueOrThrow({ where: { id: harmful.id } })).status).toBe("stopped");
    expect((await db.experiment.findUniqueOrThrow({ where: { id: queued.id } })).status).toBe("running");
    const cfg = fake.lastConfig();
    expect(cfg.x.map((x: { id: string }) => x.id)).toEqual([queued.id]);
    expect(cfg.r.map((r: { id: string }) => r.id)).toEqual([ro.id]);

    // The rollout hurts against its holdback: Solen reverts it on its own.
    await seedArms(ro.id, "r", [{ arm: "on", visitors: 6000, conversions: 120 }, { arm: "holdback", visitors: 400, conversions: 24 }], new Date());
    const second = await evaluateShop(SHOP, { admin: fake.admin });
    expect(second.actions).toContain(`rollout_reverted:${ro.id}`);
    expect((await db.rollout.findUniqueOrThrow({ where: { id: ro.id } })).outcome).toBe("reverted_harmful");
    expect(fake.lastConfig().r).toEqual([]);
  });

  it("never auto-starts sensitive tests, nor anything in validation mode", async () => {
    await ensureShop(SHOP);
    const sensitive = await createExperiment(SHOP, input({
      variants: [
        { key: "control", name: "Original", weight: 50, ops: [] },
        { key: "b", name: "Promo", weight: 50, ops: [{ t: "insert", s: ".product__title", p: "after", v: "-20 % aujourd'hui" }] },
      ],
    }));
    await transitionExperiment(SHOP, sensitive.id, "queue");
    await db.shop.update({ where: { id: SHOP }, data: { autonomy: "autopilot" } });
    expect((await evaluateShop(SHOP)).actions).toEqual([]);
    const standard = await createExperiment(SHOP, input({ name: "Standard", pageType: "index" }));
    await transitionExperiment(SHOP, standard.id, "queue");
    await db.shop.update({ where: { id: SHOP }, data: { autonomy: "validation" } });
    expect((await evaluateShop(SHOP)).actions).toEqual([]);
  });

  // The scheduler, POST /jobs/evaluate, a merchant opening the app and a second instance can all
  // evaluate the same shop at the same moment: every decision must still happen exactly once.
  it("concurrent evaluations act once: one completion, one rollout, one test per page", async () => {
    await ensureShop(SHOP);
    await db.shop.update({ where: { id: SHOP }, data: { autonomy: "autopilot" } });
    const started = new Date(Date.now() - 10 * DAY);
    const exp = await createExperiment(SHOP, input());
    await transitionExperiment(SHOP, exp.id, "start", { now: started });
    await seedArms(exp.id, "x", [{ arm: "control", visitors: 3000, conversions: 90 }, { arm: "b", visitors: 3000, conversions: 135 }], started);
    const a = await createExperiment(SHOP, input({ name: "A", pageType: "collection" }));
    const b = await createExperiment(SHOP, input({ name: "B", pageType: "collection" }));
    await transitionExperiment(SHOP, a.id, "queue");
    await transitionExperiment(SHOP, b.id, "queue");

    const fake = fakeAdmin();
    await Promise.all([1, 2, 3, 4].map(() => evaluateShop(SHOP, { admin: fake.admin })));

    expect(await db.rollout.count({ where: { experimentId: exp.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { shopId: SHOP, action: "experiment.completed_winner" } })).toBe(1);
    const running = await db.experiment.findMany({ where: { shopId: SHOP, status: "running" } });
    expect(running).toHaveLength(1);
    const ro = await db.rollout.findFirstOrThrow({ where: { experimentId: exp.id } });
    // Publishes never reuse a revision, and the last one is the current state.
    const revs = fake.metafields.map((m) => JSON.parse(m).rev as number);
    expect(new Set(revs).size).toBe(revs.length);
    expect((await db.shop.findUniqueOrThrow({ where: { id: SHOP } })).configRev).toBe(Math.max(...revs));
    expect(fake.lastConfig().x.map((x: { id: string }) => x.id)).toEqual([running[0].id]);
    expect(fake.lastConfig().r.map((r: { id: string }) => r.id)).toEqual([ro.id]);
  });

  it("two starts on one page at once: one wins, the other is refused", async () => {
    await ensureShop(SHOP);
    const a = await createExperiment(SHOP, input({ name: "A" }));
    const b = await createExperiment(SHOP, input({ name: "B" }));
    const results = await Promise.allSettled([transitionExperiment(SHOP, a.id, "start"), transitionExperiment(SHOP, b.id, "start")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toBeInstanceOf(LifecycleError);
    expect(await db.experiment.count({ where: { shopId: SHOP, status: "running" } })).toBe(1);
  });

  it("a merchant stop racing an evaluation leaves one consistent outcome", async () => {
    await ensureShop(SHOP);
    const started = new Date(Date.now() - 10 * DAY);
    const exp = await createExperiment(SHOP, input());
    await transitionExperiment(SHOP, exp.id, "start", { now: started });
    await seedArms(exp.id, "x", [{ arm: "control", visitors: 3000, conversions: 90 }, { arm: "b", visitors: 3000, conversions: 135 }], started);
    const [stop] = await Promise.allSettled([transitionExperiment(SHOP, exp.id, "stop"), evaluateShop(SHOP)]);
    const final = await db.experiment.findUniqueOrThrow({ where: { id: exp.id } });
    const rollouts = await db.rollout.count({ where: { experimentId: exp.id } });
    if (final.status === "stopped") {
      expect(stop.status).toBe("fulfilled");
      expect(rollouts).toBe(0);
    } else {
      expect(final).toMatchObject({ status: "completed", winner: "b" });
      expect(stop.status).toBe("rejected");
      expect(rollouts).toBe(1);
    }
  });

  it("deletes everything on shop/redact and purges old funnel data", async () => {
    await ensureShop(SHOP);
    const exp = await createExperiment(SHOP, input());
    await transitionExperiment(SHOP, exp.id, "start");
    await ingest(SHOP, [
      { n: "pv", t: Date.now(), v: "visitor0009", pt: "index", d: "desktop", s: "direct", nv: 1 },
      { n: "pv", t: Date.now() - 1000 * DAY, v: "visitor0010", pt: "index", d: "desktop", s: "direct", nv: 1 },
    ]);
    const purged = await purgeOldData();
    expect(purged.visitorDays).toBe(0); // the old event was clamped to now, so both rows are recent
    await db.visitorDay.create({ data: { shopId: SHOP, day: new Date(Date.now() - 200 * DAY), visitorId: "old0000001" } });
    expect((await purgeOldData()).visitorDays).toBe(1);
    await deleteShopData(SHOP);
    for (const n of [await db.shop.count(), await db.experiment.count(), await db.visitorDay.count(), await db.auditLog.count()]) expect(n).toBe(0);
  });

  it("checks managed pricing status", async () => {
    expect(await hasActivePlan(fakeAdmin({ activePlan: true }).admin)).toBe(true);
    expect(await hasActivePlan(fakeAdmin().admin)).toBe(false);
  });
});
