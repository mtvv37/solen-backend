import { describe, expect, it, vi } from "vitest";
import { build } from "esbuild";
import { createCollector, type PixelApi } from "../extensions/solen-pixel/src/collector";

function harness(settings: Record<string, unknown> = { endpoint: "https://app.example.com/collect", writeKey: "k".repeat(24) }, cookie = "abcdefgh1234") {
  const handlers = new Map<string, (e: any) => unknown>();
  const session = new Map<string, string>();
  const local = new Map<string, string>();
  const api = {
    analytics: { subscribe: (name: string, cb: (e: any) => unknown) => handlers.set(name, cb) },
    browser: {
      cookie: { get: async () => cookie },
      sessionStorage: { getItem: async (k: string) => session.get(k) ?? null, setItem: async (k: string, v: string) => void session.set(k, v) },
      localStorage: { getItem: async (k: string) => local.get(k) ?? null, setItem: async (k: string, v: string) => void local.set(k, v) },
    },
    settings,
  } as unknown as PixelApi;
  const calls: any[] = [];
  const timers: Array<() => void> = [];
  const ok = createCollector(api, {
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init.body)), init });
    },
    setTimeout: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout: () => undefined,
  });
  const fire = async (name: string, event: any) => {
    await handlers.get(name)!({ clientId: "shopify-client-1", timestamp: "2026-12-11T10:00:00.000Z", ...event });
  };
  return { ok, calls, fire, timers, handlers };
}

const ctx = (path: string, search = "", referrer = "", width = 390) => ({
  context: {
    document: { location: { href: `https://shop.example.com${path}${search}`, hostname: "shop.example.com", pathname: path }, referrer },
    window: { innerWidth: width },
  },
});

describe("pixel collector", () => {
  it("refuses to start without a valid endpoint and key", () => {
    expect(harness({}).ok).toBe(false);
    expect(harness({ endpoint: "http://insecure.example.com", writeKey: "k".repeat(24) }).ok).toBe(false);
    expect(harness({ endpoint: "https://app.example.com/collect", writeKey: "short" }).ok).toBe(false);
  });

  it("batches page views with segment info, then flushes on the timer", async () => {
    const h = harness();
    await h.fire("page_viewed", ctx("/products/hoodie", "?utm_medium=cpc"));
    expect(h.calls).toHaveLength(0);
    h.timers[0]();
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0].url).toBe("https://app.example.com/collect");
    expect(h.calls[0].init.keepalive).toBe(true);
    expect(h.calls[0].body.k).toBe("k".repeat(24));
    expect(h.calls[0].body.e[0]).toMatchObject({ n: "pv", v: "abcdefgh1234", c: "shopify-client-1", pt: "product", d: "mobile", s: "paid", nv: 1 });
    expect(h.calls[0].body.e[0].t).toBe(Date.parse("2026-12-11T10:00:00.000Z"));
  });

  it("keeps the session source and marks later sessions as returning", async () => {
    const h = harness();
    await h.fire("page_viewed", ctx("/", "", "https://www.google.com/", 1200));
    await h.fire("page_viewed", ctx("/collections/all", "", "https://shop.example.com/", 1200));
    h.timers[0]();
    const [a, b] = h.calls[0].body.e;
    expect(a).toMatchObject({ s: "search", d: "desktop", pt: "index" });
    expect(b).toMatchObject({ s: "search", pt: "collection", nv: 1 });
  });

  it("sends cart, checkout and order events immediately, without personal data", async () => {
    const h = harness();
    await h.fire("product_added_to_cart", {
      data: { cartLine: { quantity: 2, merchandise: { product: { id: "gid://shopify/Product/1", title: "Hoodie" } }, cost: { totalAmount: { amount: 98, currencyCode: "EUR" } } } },
    });
    await h.fire("checkout_completed", {
      data: {
        checkout: {
          email: "someone@example.com",
          order: { id: "gid://shopify/Order/9" },
          currencyCode: "EUR",
          subtotalPrice: { amount: 98.004, currencyCode: "EUR" },
          totalPrice: { amount: 104.9, currencyCode: "EUR" },
          lineItems: [{ variant: { product: { id: "gid://shopify/Product/1" } } }],
          shippingAddress: { address1: "1 rue X" },
        },
      },
    });
    expect(h.calls).toHaveLength(2);
    expect(h.calls[0].body.e[0]).toMatchObject({ n: "atc", pid: "gid://shopify/Product/1", q: 2, val: 98, cur: "EUR" });
    const order = h.calls[1].body.e[0];
    expect(order).toMatchObject({ n: "co", oid: "gid://shopify/Order/9", val: 98, cur: "EUR", pids: ["gid://shopify/Product/1"] });
    expect(JSON.stringify(h.calls)).not.toMatch(/someone@example|rue X/);
  });

  it("forwards valid exposures and drops forged ones", async () => {
    const h = harness();
    await h.fire("solen:exposure", { customData: { s: "cexp123456", k: "x", a: "b", v: "abcdefgh1234", g: { d: "mobile", n: "new", s: "paid", c: "FR" }, rev: 3 } });
    await h.fire("solen:exposure", { customData: { s: "<script>", k: "x", a: "b", v: "abcdefgh1234" } });
    await h.fire("solen:exposure", { customData: { s: "cexp123456", k: "z", a: "b", v: "abcdefgh1234" } });
    await h.fire("solen:exposure", { customData: null });
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0].body.e[0]).toMatchObject({ n: "x", s: "cexp123456", k: "x", a: "b", v: "abcdefgh1234", g: { d: "mobile", c: "FR" }, rev: 3 });
  });

  it("falls back gracefully when the visitor cookie is missing", async () => {
    const h = harness(undefined, "");
    await h.fire("checkout_started", { data: { checkout: { totalPrice: { amount: 10 }, currencyCode: "EUR" } } });
    expect(h.calls[0].body.e[0].v).toBeUndefined();
    expect(h.calls[0].body.e[0].c).toBe("shopify-client-1");
  });

  it("bundles like the Shopify CLI would (shared imports resolve, no Node APIs)", async () => {
    const out = await build({
      entryPoints: ["extensions/solen-pixel/src/index.ts"],
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      minify: true,
    });
    expect(out.outputFiles[0].text.length).toBeLessThan(30000);
  });
});

void vi;
