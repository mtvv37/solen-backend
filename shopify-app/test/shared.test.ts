import { describe, expect, it } from "vitest";
import { bucket, hash32, inHoldback, inTraffic, pickArm } from "../app/shared/hash";
import {
  classifySource,
  deviceFromWidth,
  matchSegment,
  pageTypeFromPath,
  pageTypeFromTemplate,
  type VisitorSegment,
} from "../app/shared/segments";
import { classifyRisk, splitSelectorList, validateOp, validateOps, validateSelector, type Op } from "../app/shared/ops";
import { appliesToPage, isExcludedPath, serializeRuntimeConfig } from "../app/shared/runtime-config";

const ids = Array.from({ length: 20000 }, (_, i) => `v${i.toString(36)}x${(i * 7919).toString(36)}`);

describe("hash", () => {
  it("is deterministic and 32-bit unsigned", () => {
    expect(hash32("abc")).toBe(hash32("abc"));
    expect(hash32("abc")).not.toBe(hash32("abd"));
    for (const id of ids.slice(0, 100)) {
      const h = hash32(id);
      expect(Number.isInteger(h) && h >= 0 && h < 2 ** 32).toBe(true);
    }
  });

  it("spreads visitors evenly across buckets (chi-square)", () => {
    const counts = new Array(20).fill(0);
    for (const id of ids) counts[bucket(id, 20)]++;
    const expected = ids.length / 20;
    const chi2 = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
    // 19 degrees of freedom: the 99.9th percentile is 43.8.
    expect(chi2).toBeLessThan(43.8);
  });

  it("splits traffic and arms close to the requested shares, independently", () => {
    const inside = ids.filter((id) => inTraffic(id, "exp1:1", 30));
    expect(inside.length / ids.length).toBeGreaterThan(0.28);
    expect(inside.length / ids.length).toBeLessThan(0.32);
    const arms = [
      { k: "control", w: 50 },
      { k: "b", w: 50 },
    ];
    const bInside = inside.filter((id) => pickArm(id, "exp1:1", arms) === "b").length / inside.length;
    expect(bInside).toBeGreaterThan(0.46);
    expect(bInside).toBeLessThan(0.54);
  });

  it("is sticky per visitor and reshuffles with a new salt", () => {
    const arms = [
      { k: "control", w: 1 },
      { k: "b", w: 1 },
    ];
    const a = ids.slice(0, 2000).map((id) => pickArm(id, "s1", arms));
    expect(ids.slice(0, 2000).map((id) => pickArm(id, "s1", arms))).toEqual(a);
    const b = ids.slice(0, 2000).map((id) => pickArm(id, "s2", arms));
    const same = a.filter((x, i) => x === b[i]).length / a.length;
    expect(same).toBeGreaterThan(0.4);
    expect(same).toBeLessThan(0.6);
  });

  it("respects weights and edge cases", () => {
    expect(pickArm("x", "s", [])).toBeNull();
    expect(pickArm("x", "s", [{ k: "a", w: 0 }])).toBeNull();
    expect(pickArm("x", "s", [{ k: "a", w: 0 }, { k: "b", w: 5 }])).toBe("b");
    const three = ids.map((id) => pickArm(id, "w", [{ k: "a", w: 1 }, { k: "b", w: 2 }, { k: "c", w: 1 }]));
    const share = three.filter((x) => x === "b").length / three.length;
    expect(share).toBeGreaterThan(0.47);
    expect(share).toBeLessThan(0.53);
    expect(inTraffic("x", "s", 100)).toBe(true);
    expect(inTraffic("x", "s", 0)).toBe(false);
    expect(inHoldback("x", "s", 0)).toBe(false);
    const held = ids.filter((id) => inHoldback(id, "r1", 5)).length / ids.length;
    expect(held).toBeGreaterThan(0.04);
    expect(held).toBeLessThan(0.06);
  });
});

describe("segments", () => {
  const seg: VisitorSegment = { device: "mobile", visitor: "new", source: "paid", country: "fr" };

  it("matches every defined dimension, ignores empty ones", () => {
    expect(matchSegment(undefined, seg)).toBe(true);
    expect(matchSegment({}, seg)).toBe(true);
    expect(matchSegment({ device: [] }, seg)).toBe(true);
    expect(matchSegment({ device: ["mobile"], source: ["paid", "social"] }, seg)).toBe(true);
    expect(matchSegment({ device: ["desktop"] }, seg)).toBe(false);
    expect(matchSegment({ visitor: ["returning"] }, seg)).toBe(false);
    expect(matchSegment({ country: ["FR", "BE"] }, seg)).toBe(true);
    expect(matchSegment({ country: ["BE"] }, seg)).toBe(false);
    expect(matchSegment({ country: ["FR"] }, { ...seg, country: null })).toBe(false);
  });

  it("uses the 750px theme breakpoint for devices", () => {
    expect(deviceFromWidth(390)).toBe("mobile");
    expect(deviceFromWidth(749)).toBe("mobile");
    expect(deviceFromWidth(750)).toBe("desktop");
    expect(deviceFromWidth(0)).toBe("desktop");
  });

  it("classifies traffic sources", () => {
    const host = "shop.example.com";
    const c = (url: string, referrer = "") => classifySource({ url, referrer, host });
    expect(c("https://shop.example.com/")).toBe("direct");
    expect(c("https://shop.example.com/", "https://shop.example.com/collections/all")).toBe("direct");
    expect(c("https://shop.example.com/?gclid=abc", "https://www.google.com/")).toBe("paid");
    expect(c("https://shop.example.com/?utm_medium=cpc&utm_source=google")).toBe("paid");
    expect(c("https://shop.example.com/?utm_medium=paid_social&utm_source=facebook")).toBe("paid");
    expect(c("https://shop.example.com/", "https://www.google.fr/")).toBe("search");
    expect(c("https://shop.example.com/", "https://duckduckgo.com/")).toBe("search");
    expect(c("https://shop.example.com/", "https://l.instagram.com/")).toBe("social");
    expect(c("https://shop.example.com/", "https://t.co/xyz")).toBe("social");
    expect(c("https://shop.example.com/?fbclid=1")).toBe("social");
    expect(c("https://shop.example.com/?utm_medium=email&utm_source=klaviyo")).toBe("email");
    expect(c("https://shop.example.com/?utm_source=klaviyo")).toBe("email");
    expect(c("https://shop.example.com/", "https://blog.someone.com/post")).toBe("referral");
    expect(c("not a url", "also not")).toBe("direct");
  });

  it("maps templates and paths to page types", () => {
    expect(pageTypeFromTemplate("product")).toBe("product");
    expect(pageTypeFromTemplate("list-collections")).toBe("collection");
    expect(pageTypeFromTemplate("customers/account")).toBeNull();
    expect(pageTypeFromPath("/")).toBe("index");
    expect(pageTypeFromPath("/fr")).toBe("index");
    expect(pageTypeFromPath("/products/hoodie")).toBe("product");
    expect(pageTypeFromPath("/fr/products/hoodie")).toBe("product");
    expect(pageTypeFromPath("/en-ca/collections/sale/products/hoodie")).toBe("product");
    expect(pageTypeFromPath("/collections/sale")).toBe("collection");
    expect(pageTypeFromPath("/cart")).toBe("cart");
    expect(pageTypeFromPath("/search?q=a")).toBe("search");
    expect(pageTypeFromPath("/pages/faq")).toBe("page");
    expect(pageTypeFromPath("/blogs/news")).toBeNull();
  });
});

describe("ops validation", () => {
  it("accepts the five operations and normalises text", () => {
    const ops = [
      { t: "text", s: "product-form button[type=submit] span", v: "  Ajouter   au panier  " },
      { t: "insert", s: ".product__title", p: "after", v: "Fabriqué en France" },
      { t: "hide", s: ".trust-badges" },
      { t: "style", s: "product-form button", c: { "font-size": "18px", "background-color": "#111" } },
      { t: "move", s: ".product__description", to: ".product-form", p: "before" },
    ];
    const r = validateOps(ops);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value[0]).toEqual({ t: "text", s: "product-form button[type=submit] span", v: "Ajouter au panier" });
      expect(r.value[1]).toMatchObject({ k: "note" });
    }
  });

  it("rejects unsafe or malformed input", () => {
    expect(validateOp({ t: "eval", s: "div" }).ok).toBe(false);
    expect(validateOp({ t: "hide", s: "" }).ok).toBe(false);
    expect(validateOp({ t: "hide", s: "div { color: red }" }).ok).toBe(false);
    expect(validateOp({ t: "hide", s: "</style><script>" }).ok).toBe(false);
    expect(validateOp({ t: "hide", s: "a[href" }).ok).toBe(false);
    expect(validateOp({ t: "hide", s: "body" })).toMatchObject({ ok: false, error: "forbidden_selector" });
    expect(validateOp({ t: "hide", s: ".x, script" })).toMatchObject({ ok: false, error: "forbidden_selector" });
    expect(validateOp({ t: "hide", s: "body .product__title" }).ok).toBe(true);
    expect(validateOp({ t: "text", s: "h1", v: "x".repeat(281) }).ok).toBe(false);
    expect(validateOp({ t: "insert", s: "h1", p: "inside", v: "x" }).ok).toBe(false);
    expect(validateOp({ t: "style", s: "h1", c: { "background-image": "url(x)" } }).ok).toBe(false);
    expect(validateOp({ t: "style", s: "h1", c: { color: "expression(alert(1))" } }).ok).toBe(false);
    expect(validateOp({ t: "style", s: "h1", c: { display: "none" } }).ok).toBe(false);
    expect(validateOps(new Array(13).fill({ t: "hide", s: "p" }))).toMatchObject({ ok: false, error: "too_many_ops" });
    expect(validateOps([{ t: "hide", s: "p" }, { t: "x" }])).toMatchObject({ ok: false, index: 1 });
  });

  it("splits selector lists on top-level commas only", () => {
    expect(splitSelectorList("a, b:is(c, d), [data-x='1,2']")).toEqual(["a", " b:is(c, d)", " [data-x='1,2']"]);
    expect(validateSelector("a:is(.x, .y) > span").ok).toBe(true);
  });
});

describe("risk", () => {
  const std = (ops: Op[]) => classifyRisk(ops).level;

  it("keeps copy and layout changes standard", () => {
    expect(std([{ t: "text", s: "product-form button span", v: "Je le veux" }])).toBe("standard");
    expect(std([{ t: "style", s: ".product__title", c: { "font-size": "28px" } }])).toBe("standard");
    expect(std([{ t: "move", s: ".product__description", to: ".product__title", p: "after" }])).toBe("standard");
    expect(std([{ t: "hide", s: ".trust-badges" }])).toBe("standard");
  });

  it("flags prices, promotions, claims, checkout, legal, branding and the purchase path", () => {
    expect(classifyRisk([{ t: "style", s: ".price__regular", c: { color: "red" } }]).reasons).toContain("price");
    expect(classifyRisk([{ t: "text", s: "h1", v: "Seulement 19,90 €" }]).reasons).toContain("price");
    expect(classifyRisk([{ t: "insert", s: "h1", p: "after", v: "-20 % aujourd'hui" }]).reasons).toContain("promotion");
    expect(classifyRisk([{ t: "insert", s: "h1", p: "after", v: "Livraison offerte dès 50 €" }]).reasons).toEqual(
      expect.arrayContaining(["claim", "promotion", "price"]),
    );
    expect(classifyRisk([{ t: "hide", s: "shopify-payment-button" }]).reasons).toContain("checkout");
    expect(classifyRisk([{ t: "hide", s: "product-form button[type=submit]" }]).reasons).toContain("purchase_control");
    expect(classifyRisk([{ t: "text", s: ".footer__policies a", v: "Conditions" }]).reasons).toContain("legal");
    expect(classifyRisk([{ t: "style", s: ".header__heading-logo", c: { width: "80px" } }]).reasons).toContain("branding");
    expect(classifyRisk([{ t: "hide", s: ".my-guarantee" }], [".my-guarantee"]).reasons).toEqual(["protected_selector"]);
  });
});

describe("runtime config", () => {
  it("matches page type and path", () => {
    expect(appliesToPage({ pg: "product" }, { type: "product", path: "/products/a" })).toBe(true);
    expect(appliesToPage({ pg: "product" }, { type: "collection", path: "/collections/a" })).toBe(false);
    expect(appliesToPage({ pg: "any", path: "hoodie" }, { type: "product", path: "/products/Hoodie-Black" })).toBe(true);
    expect(appliesToPage({ pg: "any", path: "hoodie" }, { type: "product", path: "/products/tee" })).toBe(false);
  });

  it("never acts on checkout, account or policy pages", () => {
    expect(isExcludedPath("/checkouts/cn/abc")).toBe(true);
    expect(isExcludedPath("/account/login")).toBe(true);
    expect(isExcludedPath("/fr/account")).toBe(false);
    expect(isExcludedPath("/en/checkouts/x")).toBe(true);
    expect(isExcludedPath("/policies/refund-policy")).toBe(true);
    expect(isExcludedPath("/products/a")).toBe(false);
  });

  it("refuses a config over the size budget", () => {
    const big = { v: 1, rev: 1, x: [], r: [{ id: "r", salt: "r", pg: "any" as const, hb: 0, o: [{ t: "text" as const, s: "h1", v: "x".repeat(60000) }] }] };
    expect(() => serializeRuntimeConfig(big)).toThrow(/runtime_config_too_large/);
    expect(serializeRuntimeConfig({ v: 1, rev: 2, x: [], r: [] })).toBe('{"v":1,"rev":2,"x":[],"r":[]}');
  });
});
