import { describe, expect, it } from "vitest";
import { draftFromExperiment, draftToPayload, emptyDraft, opFromDraft, opToDraft, parseCss } from "../app/lib/experiment-draft";
import { parseExperimentInput } from "../app/lib/experiment-input";
import { breakdown, estimateTest, findLeaks, summarize, testPlan, twoProportionZ, type FunnelRow, type TestShape } from "../app/lib/insights";
import { RECIPES, recipesForStep } from "../app/lib/recipes";
import { classifyRisk, validateOps, type Op } from "../app/shared/ops";
import { en, fr } from "../app/i18n/messages";
import { translate } from "../app/i18n";

describe("experiment draft <-> payload", () => {
  it("round-trips every operation type", () => {
    const ops: Op[] = [
      { t: "text", s: "h1", v: "Titre" },
      { t: "insert", s: ".product-form", p: "after", v: "Note", k: "badge" },
      { t: "hide", s: ".trust" },
      { t: "style", s: "button", c: { "font-size": "18px", color: "#111" } },
      { t: "move", s: ".a", to: ".b", p: "before" },
    ];
    expect(ops.map((op) => opFromDraft(opToDraft(op)))).toEqual(ops);
  });

  it("parses CSS lines leniently", () => {
    expect(parseCss("color: red\nfont-size:18px;  ;nonsense\n: x")).toEqual({ color: "red", "font-size": "18px" });
  });

  it("turns a filled form into a valid experiment", () => {
    const d = emptyDraft({ recipe: "atc_label", device: "mobile", observation: "Les mobiles ajoutent moins au panier." });
    d.name = "Bouton plus direct";
    d.hypothesis = "Un libellé plus direct fera ajouter au panier plus souvent.";
    d.variants[1].ops[0].v = "Je le veux";
    const parsed = parseExperimentInput(draftToPayload(d));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.segment).toEqual({ device: ["mobile"] });
      expect(parsed.value.variants[1].ops).toEqual([{ t: "text", s: 'form[action*="/cart/add"] button[type="submit"]', v: "Je le veux" }]);
      expect(draftFromExperiment({ ...parsed.value, segment: parsed.value.segment, variants: parsed.value.variants.map((v) => ({ ...v })) }).variants[1].ops[0].v).toBe("Je le veux");
    }
  });

  it("reports the failing operation by index", () => {
    const d = emptyDraft();
    d.name = "Test";
    d.hypothesis = "Une hypothèse suffisamment longue.";
    d.variants[1].ops = [opToDraft({ t: "hide", s: ".ok" }), { ...opToDraft({ t: "hide", s: "x" }), s: "body" }];
    const parsed = parseExperimentInput(draftToPayload(d));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors["variants.1.ops.1"]).toBe("forbidden_selector");
  });
});

describe("recipes", () => {
  it("produce valid operations, standard unless they carry merchant claims", () => {
    for (const r of RECIPES) {
      const ops = r.ops("Fabriqué à Lyon");
      expect(validateOps(ops).ok, r.key).toBe(true);
    }
    const emphasis = RECIPES.find((r) => r.key === "atc_emphasis")!;
    expect(classifyRisk(emphasis.ops("")).level).toBe("standard");
    const reassurance = RECIPES.find((r) => r.key === "reassurance_line")!;
    expect(classifyRisk(reassurance.ops("Livraison offerte dès 50 €")).level).toBe("sensitive");
    expect(recipesForStep("product_to_cart").length).toBeGreaterThan(0);
  });
});

describe("insights", () => {
  const row = (device: string, source: string, visitors: number, productViewers: number, carts: number, checkouts: number, buyers: number): FunnelRow => ({
    device,
    source,
    visitorType: "new",
    visitors,
    productViewers,
    carts,
    checkouts,
    buyers,
    revenueCents: buyers * 5000,
  });
  const rows = [row("mobile", "paid", 4000, 2400, 120, 80, 40), row("desktop", "paid", 2000, 1200, 150, 100, 60), row("desktop", "search", 1000, 600, 70, 50, 30)];

  it("summarizes and breaks down the funnel", () => {
    const total = summarize(rows);
    expect(total.visitors).toBe(7000);
    expect(total.rates.overall).toBeCloseTo(130 / 7000, 6);
    expect(breakdown(rows, "device").map((g) => g.value)).toEqual(["mobile", "desktop"]);
  });

  it("finds the mobile product-to-cart leak and nothing on balanced steps", () => {
    const leaks = findLeaks(rows);
    expect(leaks[0]).toMatchObject({ dimension: "device", value: "mobile", step: "product_to_cart" });
    expect(leaks[0].lost).toBeGreaterThan(100);
    expect(leaks.some((l) => l.step === "visit_to_product")).toBe(false);
    expect(findLeaks([row("mobile", "paid", 50, 30, 1, 1, 1), row("desktop", "paid", 50, 30, 10, 5, 3)])).toEqual([]);
  });

  it("computes the two-proportion z statistic", () => {
    expect(twoProportionZ(50, 1000, 100, 1000)).toBeLessThan(-4);
    expect(twoProportionZ(0, 0, 1, 10)).toBe(0);
  });
});

describe("i18n", () => {
  it("has every key in both languages and fills variables", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(fr)) {
      const vars = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();
      expect(vars(value), key).toEqual(vars(en[key as keyof typeof en]));
    }
    expect(translate("fr", "common.days", { n: 7 })).toBe("7 jours");
    expect(translate("en", "exp.reason.min_days", { n: 7, d: 3 })).toBe("7 days minimum (day 3)");
  });

  it("never uses long dashes in interface copy", () => {
    for (const value of [...Object.values(en), ...Object.values(fr)]) expect(value).not.toMatch(/[—–]/);
  });
});

describe("is there enough traffic to test", () => {
  const store = (visitors: number) =>
    summarize([{ device: "mobile", source: "direct", visitorType: "new", visitors, productViewers: visitors * 0.6, carts: visitors * 0.042, checkouts: visitors * 0.014, buyers: visitors * 0.014, revenueCents: 0 }]);
  const settings = { minDays: 7, maxDays: 28 };

  it("measures orders on every visitor and add to cart on product page visitors", () => {
    const plan = testPlan(store(100_000), 30, settings);
    expect(plan.lines.map((l) => l.metric)).toEqual(["order", "add_to_cart"]);
    expect(plan.lines[0]).toMatchObject({ rate: 0.014 });
    expect(plan.lines[0].perDay).toBeCloseTo(100_000 / 30);
    expect(plan.lines[1]).toMatchObject({ perDay: 2000, rate: 0.07 });
    // Add to cart converts more often, so it needs fewer days.
    expect(plan.lines[1].d20!).toBeLessThan(plan.lines[0].d20!);
  });

  it("compares the days needed with the maximum duration of a test", () => {
    expect(testPlan(store(300_000), 30, settings).verdict).toBe("small_changes");
    const mid = testPlan(store(100_000), 30, settings);
    expect(mid.verdict).toBe("bold_changes");
    expect(mid.lines.every((l) => l.d10! > 28)).toBe(true);
    expect(testPlan(store(5_000), 30, settings).verdict).toBe("too_low");
    // A longer maximum duration lets smaller differences show up.
    expect(testPlan(store(100_000), 30, { minDays: 7, maxDays: 60 })).toMatchObject({ verdict: "small_changes", maxDays: 60 });
  });

  it("never promises a result before the minimum duration, and says nothing without data", () => {
    const huge = testPlan(store(3_000_000), 30, settings);
    expect(huge.lines.map((l) => [l.d10, l.d20])).toEqual([[7, 7], [7, 7]]);
    const empty = testPlan(store(0), 30, settings);
    expect(empty.lines.every((l) => l.d10 === null && l.d20 === null)).toBe(true);
    expect(empty.verdict).toBe("too_low");
  });
});

describe("estimated duration of a test", () => {
  const settings = { minDays: 7, maxDays: 28 };
  // 30 days: 60,000 mobile and 30,000 desktop visitors, 60% see a product page, 7% of those add to cart.
  const rows: FunnelRow[] = [
    { device: "mobile", source: "social", visitorType: "new", visitors: 60_000, productViewers: 36_000, carts: 2_520, checkouts: 1_100, buyers: 840, revenueCents: 0 },
    { device: "desktop", source: "search", visitorType: "returning", visitors: 30_000, productViewers: 18_000, carts: 1_260, checkouts: 560, buyers: 420, revenueCents: 0 },
  ];
  const shape = (patch: Partial<TestShape> = {}): TestShape => ({ pageType: "product", pathFilter: "", device: [], visitor: [], source: [], country: "", traffic: 100, metric: "add_to_cart", versions: 2, ...patch });

  it("counts product page visitors of the segment, times the share of traffic", () => {
    const all = estimateTest(rows, 30, shape(), settings);
    expect(all).toMatchObject({ kind: "estimate", perDay: 1800, rate: 0.07, narrowed: false, maxDays: 28 });
    const mobileHalf = estimateTest(rows, 30, shape({ device: ["mobile"], traffic: 50 }), settings);
    expect(mobileHalf).toMatchObject({ kind: "estimate", perDay: 600, rate: 0.07 });
    if (all.kind !== "estimate" || mobileHalf.kind !== "estimate") throw new Error("expected estimates");
    expect(mobileHalf.d20!).toBeGreaterThan(all.d20!);
  });

  it("uses the metric's conversions and the whole store for a test on every page", () => {
    const orders = estimateTest(rows, 30, shape({ pageType: "any", metric: "order" }), settings);
    expect(orders).toMatchObject({ kind: "estimate", perDay: 3000, rate: 0.014 });
    const checkout = estimateTest(rows, 30, shape({ metric: "checkout" }), settings);
    expect(checkout.kind === "estimate" && checkout.rate).toBeCloseTo(1_660 / 54_000);
  });

  it("gives the same verdicts as the traffic planner, and more versions take longer", () => {
    expect(estimateTest(rows, 30, shape(), settings)).toMatchObject({ verdict: "bold_changes" });
    expect(estimateTest(rows, 30, shape({ device: ["desktop"], traffic: 20 }), settings)).toMatchObject({ verdict: "too_low" });
    const two = estimateTest(rows, 30, shape(), settings);
    const three = estimateTest(rows, 30, shape({ versions: 3 }), settings);
    if (two.kind !== "estimate" || three.kind !== "estimate") throw new Error("expected estimates");
    expect(three.d20!).toBeGreaterThan(two.d20!);
  });

  it("says when it cannot estimate, and flags a path filter as an upper bound", () => {
    expect(estimateTest(rows, 30, shape({ pageType: "collection" }), settings)).toEqual({ kind: "unknown_page" });
    expect(estimateTest(rows, 30, shape({ country: "FR" }), settings)).toEqual({ kind: "unknown_country" });
    expect(estimateTest(rows, 30, shape({ source: ["email"] }), settings)).toEqual({ kind: "no_data" });
    expect(estimateTest([], 30, shape(), settings)).toEqual({ kind: "no_data" });
    expect(estimateTest(rows, 30, shape({ pathFilter: "/products/hoodie" }), settings)).toMatchObject({ kind: "estimate", narrowed: true });
  });
});
