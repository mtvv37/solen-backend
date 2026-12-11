// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Applier } from "../runtime/src/apply";
import { antiFlicker, boot, decide, EXPOSURE_EVENT } from "../runtime/src/runtime";
import type { RuntimeConfig } from "../app/shared/runtime-config";
import type { VisitorSegment } from "../app/shared/segments";

const PRODUCT_HTML = `
  <h1 class="product__title">Hoodie</h1>
  <div class="price"><span class="price-item">49,00 €</span></div>
  <form action="/cart/add" class="product-form">
    <button type="submit" name="add"><svg class="icon"></svg><span>Ajouter au panier</span></button>
  </form>
  <div class="product__description">Coton bio.</div>
  <div class="trust">Paiement sécurisé</div>`;

const seg: VisitorSegment = { device: "mobile", visitor: "new", source: "paid", country: "FR" };

function config(partial: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    v: 1,
    rev: 7,
    x: [
      {
        id: "exp1",
        salt: "exp1:1",
        pg: "product",
        tr: 100,
        arms: [
          { k: "control", w: 50, o: [] },
          { k: "b", w: 50, o: [{ t: "text", s: "form.product-form button[name=add]", v: "Je le veux" }] },
        ],
      },
    ],
    r: [],
    ...partial,
  };
}

function setUrl(url: string) {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);
}

function clearCookies() {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
}

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = PRODUCT_HTML;
  document.documentElement.className = "";
  clearCookies();
  sessionStorage.clear();
  setUrl("https://shop.example.com/products/hoodie");
  delete (window as unknown as { Shopify?: unknown }).Shopify;
  delete window.__solen;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("decide", () => {
  it("assigns every visitor to one arm and reports the same trigger selectors for all arms", () => {
    const arms = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const d = decide(config(), { type: "product", path: "/products/hoodie" }, `visitor${i}abc`, seg);
      expect(d.exposures).toHaveLength(1);
      expect(d.exposures[0].sel).toEqual(["form.product-form button[name=add]"]);
      arms.add(d.exposures[0].a);
      expect(d.ops.length).toBe(d.exposures[0].a === "b" ? 1 : 0);
    }
    expect(arms).toEqual(new Set(["control", "b"]));
  });

  it("skips other page types, other segments and visitors outside the traffic share", () => {
    expect(decide(config(), { type: "collection", path: "/collections/all" }, "visitor1abc", seg).exposures).toEqual([]);
    const desktopOnly = config({ x: [{ ...config().x[0], seg: { device: ["desktop"] } }] });
    expect(decide(desktopOnly, { type: "product", path: "/p" }, "visitor1abc", seg).exposures).toEqual([]);
    const none = config({ x: [{ ...config().x[0], tr: 0 }] });
    expect(decide(none, { type: "product", path: "/p" }, "visitor1abc", seg).exposures).toEqual([]);
  });

  it("applies rollouts outside the holdback, and reports both groups", () => {
    const cfg = config({ x: [], r: [{ id: "r1", salt: "r1", pg: "product", hb: 50, o: [{ t: "hide", s: ".trust" }] }] });
    const groups = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const d = decide(cfg, { type: "product", path: "/p" }, `visitor${i}xyz`, seg);
      groups.add(d.exposures[0].a);
      expect(d.ops.length).toBe(d.exposures[0].a === "on" ? 1 : 0);
    }
    expect(groups).toEqual(new Set(["on", "holdback"]));
  });
});

describe("Applier", () => {
  it("replaces button text without touching its icon, and reverts", () => {
    const a = new Applier();
    a.add("s", [{ t: "text", s: "button[name=add]", v: "Je le veux" }]);
    a.run();
    const button = document.querySelector("button[name=add]")!;
    expect(button.textContent).toBe("Je le veux");
    expect(button.querySelector("svg")).not.toBeNull();
    a.revertAll();
    expect(button.textContent).toBe("Ajouter au panier");
  });

  it("inserts, hides, styles and moves, then undoes everything", () => {
    const a = new Applier();
    a.add("s", [
      { t: "insert", s: ".product-form", p: "after", v: "Expédié sous 24 h", k: "note" },
      { t: "hide", s: ".trust" },
      { t: "style", s: ".product__title", c: { "font-size": "32px" } },
      { t: "move", s: ".product__description", to: ".product__title", p: "after" },
    ]);
    a.run();
    a.run(); // idempotent
    expect(document.querySelectorAll(".solen-note")).toHaveLength(1);
    expect(document.querySelector(".product-form")!.nextElementSibling!.textContent).toBe("Expédié sous 24 h");
    expect((document.querySelector(".trust") as HTMLElement).style.getPropertyValue("display")).toBe("none");
    expect((document.querySelector(".product__title") as HTMLElement).style.getPropertyValue("font-size")).toBe("32px");
    expect(document.querySelector(".product__title")!.nextElementSibling!.className).toBe("product__description");
    expect(a.matchedOps("s")).toBe(4);
    a.revertAll();
    expect(document.querySelectorAll(".solen-note")).toHaveLength(0);
    expect((document.querySelector(".trust") as HTMLElement).style.getPropertyValue("display")).toBe("");
    expect(document.querySelector(".product__title")!.nextElementSibling!.className).toBe("price");
  });

  it("re-applies when the theme re-renders the element", async () => {
    vi.useFakeTimers();
    const a = new Applier();
    a.add("s", [{ t: "text", s: "button[name=add]", v: "Je le veux" }]);
    a.start();
    document.querySelector(".product-form")!.innerHTML = '<button type="submit" name="add"><span>Ajouter au panier</span></button>';
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelector("button[name=add]")!.textContent).toBe("Je le veux");
    a.stop();
  });

  it("ignores invalid selectors instead of throwing", () => {
    const a = new Applier();
    a.add("s", [{ t: "hide", s: "div[" }]);
    expect(() => a.run()).not.toThrow();
    expect(a.matchedOps("s")).toBe(0);
  });
});

describe("antiFlicker", () => {
  it("hides only the targets, and releases", () => {
    const release = antiFlicker([".product__title", "div["]);
    const cls = [...document.documentElement.classList].find((c) => c.startsWith("solen-wait-"));
    expect(cls).toBeTruthy();
    expect(document.querySelector("style[data-solen=wait]")!.textContent).toContain(":is(.product__title)");
    release();
    expect(document.documentElement.className).toBe("");
    expect(document.querySelector("style[data-solen=wait]")).toBeNull();
  });
});

function mountData(cfg: RuntimeConfig | null, extra: Record<string, unknown> = {}) {
  const el = document.createElement("script");
  el.id = "solen-data";
  el.type = "application/json";
  el.textContent = JSON.stringify({ cfg, t: "product", c: "FR", r: "/", pv: "https://cdn.example.com/solen-preview.js", ...extra });
  document.head.appendChild(el);
}

function mockShopify(consent: boolean | null) {
  const publish = vi.fn();
  // Like Shopify's, this publish only works when called on its object.
  const analytics = {
    publish(this: unknown, name: string, data: Record<string, unknown>) {
      if (this !== analytics) throw new Error("publish called without its object");
      publish(name, data);
    },
  };
  (window as unknown as { Shopify: unknown }).Shopify = {
    customerPrivacy: consent === null ? undefined : { analyticsProcessingAllowed: () => consent },
    analytics,
  };
  return publish;
}

describe("boot", () => {
  it("with consent: sets a first-party id, applies the arm and publishes one exposure", async () => {
    const publish = mockShopify(true);
    mountData(config());
    boot();
    await new Promise((r) => setTimeout(r, 50));
    const state = window.__solen!;
    expect(state.vid).toMatch(/^[a-z0-9]{8,40}$/);
    expect(document.cookie).toContain(`_solen_vid=${state.vid}`);
    const arm = state.exposures[0].a;
    expect(document.querySelector("button[name=add]")!.textContent).toBe(arm === "b" ? "Je le veux" : "Ajouter au panier");
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(EXPOSURE_EVENT, expect.objectContaining({ s: "exp1", k: "x", a: arm, v: state.vid, rev: 7 }));
    expect(publish.mock.calls[0][1].g).toMatchObject({ s: "direct", c: "FR" });
  });

  it("without consent: changes nothing and stores nothing", async () => {
    const publish = mockShopify(false);
    mountData(config({ x: [{ ...config().x[0], arms: [{ k: "b", w: 1, o: [{ t: "hide", s: ".trust" }] }] }] }));
    boot();
    await new Promise((r) => setTimeout(r, 50));
    expect(window.__solen).toBeUndefined();
    expect(document.cookie).not.toContain("_solen_vid");
    expect((document.querySelector(".trust") as HTMLElement).style.display).toBe("");
    expect(publish).not.toHaveBeenCalled();
  });

  it("does nothing when paused, on checkout pages, or with no data", async () => {
    mockShopify(true);
    mountData(config({ paused: true }));
    boot();
    expect(window.__solen).toBeUndefined();
    document.head.innerHTML = "";
    mountData(config());
    setUrl("https://shop.example.com/checkouts/cn/123");
    boot();
    expect(window.__solen).toBeUndefined();
    document.head.innerHTML = "";
    expect(() => boot()).not.toThrow();
  });

  it("loads the preview script instead of running experiments when a preview token is present", () => {
    mockShopify(true);
    setUrl("https://shop.example.com/products/hoodie?solen_preview=abc.def");
    mountData(config());
    boot();
    expect(window.__solen).toBeUndefined();
    const script = document.querySelector('script[src="https://cdn.example.com/solen-preview.js"]');
    expect(script).not.toBeNull();
    expect(sessionStorage.getItem("solen_preview")).toBe("abc.def");
  });
});
