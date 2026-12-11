import { describe, expect, it } from "vitest";
import { draftFromExperiment, draftToPayload, emptyDraft, opFromDraft, opToDraft, parseCss } from "../app/lib/experiment-draft";
import { parseExperimentInput } from "../app/lib/experiment-input";
import { breakdown, findLeaks, summarize, twoProportionZ, type FunnelRow } from "../app/lib/insights";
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
