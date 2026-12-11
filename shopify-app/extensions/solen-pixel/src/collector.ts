// Event collection for the Solen web pixel. Pure logic, injected with Shopify's pixel API so
// it can be tested. Sends no personal data: no email, no name, no address, no IP on our side.

import type {
  CustomEvent,
  ExtensionApi,
  PixelEventsCheckoutCompleted,
  PixelEventsCheckoutStarted,
  PixelEventsPageViewed,
  PixelEventsProductAddedToCart,
  PixelEventsProductViewed,
} from "@shopify/web-pixels-extension";
import { classifySource, deviceFromWidth, pageTypeFromPath } from "../../../app/shared/segments";

/** The part of Shopify's pixel API the collector uses. */
export type PixelApi = Pick<ExtensionApi, "analytics" | "browser" | "settings">;

export interface CollectorDeps {
  fetch: (url: string, init: RequestInit) => Promise<unknown>;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
}

/** Wire format, kept compact. `v` = Solen visitor id (first-party cookie), `c` = Shopify client id. */
export type WireEvent = Record<string, unknown> & { n: string; t: number };

const VALID_ID = /^[a-z0-9]{8,40}$/;
const SCOPE_ID = /^[a-z0-9]{6,40}$/i;
const FLUSH_MS = 1500;
const MAX_BATCH = 30;

function ts(event: { timestamp?: string }): number {
  const t = event.timestamp ? Date.parse(event.timestamp) : NaN;
  return Number.isFinite(t) ? t : Date.now();
}

function money(m: { amount?: number } | null | undefined): number | undefined {
  return m && typeof m.amount === "number" && Number.isFinite(m.amount) ? Math.round(m.amount * 100) / 100 : undefined;
}

function short(s: unknown, max: number): string | undefined {
  return typeof s === "string" && s ? s.slice(0, max) : undefined;
}

export function createCollector(api: PixelApi, deps: CollectorDeps = { fetch: (u, i) => fetch(u, i), setTimeout, clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }): boolean {
  const endpoint = String(api.settings.endpoint || "");
  const key = String(api.settings.writeKey || "");
  if (!/^https:\/\/[^/]+/.test(endpoint) || key.length < 16) return false;

  let queue: WireEvent[] = [];
  let timer: unknown = null;

  const flush = () => {
    if (timer) deps.clearTimeout(timer);
    timer = null;
    while (queue.length) {
      const batch = queue.slice(0, MAX_BATCH);
      queue = queue.slice(MAX_BATCH);
      // text/plain keeps this a "simple" CORS request: no preflight from the pixel sandbox.
      void deps
        .fetch(endpoint, { method: "POST", body: JSON.stringify({ k: key, e: batch }), keepalive: true, headers: { "Content-Type": "text/plain" } })
        .catch(() => undefined);
    }
  };

  const push = (event: WireEvent, urgent = false) => {
    queue.push(event);
    if (urgent || queue.length >= MAX_BATCH) flush();
    else if (!timer) timer = deps.setTimeout(flush, FLUSH_MS);
  };

  const visitorId = async (): Promise<string | undefined> => {
    try {
      const v = await api.browser.cookie.get("_solen_vid");
      return v && VALID_ID.test(v) ? v : undefined;
    } catch {
      return undefined;
    }
  };

  /** Source and new/returning, decided on the first page of the session and kept for the session. */
  const sessionInfo = async (ctx: PixelEventsPageViewed["context"] | undefined): Promise<{ s: string; nv: 0 | 1 }> => {
    try {
      const saved = await api.browser.sessionStorage.getItem("solen_px");
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    const loc = ctx?.document?.location;
    const s = classifySource({ url: String(loc?.href || ""), referrer: String(ctx?.document?.referrer || ""), host: String(loc?.hostname || "") });
    let nv: 0 | 1 = 1;
    try {
      const seen = await api.browser.localStorage.getItem("solen_px_fs");
      if (seen) nv = 0;
      else await api.browser.localStorage.setItem("solen_px_fs", String(Date.now()));
    } catch {
      // ignore
    }
    const info = { s, nv };
    try {
      await api.browser.sessionStorage.setItem("solen_px", JSON.stringify(info));
    } catch {
      // ignore
    }
    return info;
  };

  const base = async (event: { timestamp?: string; clientId?: string }): Promise<{ t: number; v?: string; c?: string }> => ({
    t: ts(event),
    v: await visitorId(),
    c: short(event.clientId, 64),
  });

  api.analytics.subscribe("page_viewed", async (event: PixelEventsPageViewed) => {
    const ctx = event.context;
    const info = await sessionInfo(ctx);
    push({
      n: "pv",
      ...(await base(event)),
      pt: pageTypeFromPath(String(ctx?.document?.location?.pathname || "/")) || "other",
      d: deviceFromWidth(Number(ctx?.window?.innerWidth) || 0),
      s: info.s,
      nv: info.nv,
    });
  });

  api.analytics.subscribe("product_viewed", async (event: PixelEventsProductViewed) => {
    const variant = event.data?.productVariant;
    const pid = short(variant?.product?.id, 64);
    if (!pid) return;
    push({ n: "pr", ...(await base(event)), pid, ti: short(variant?.product?.title, 120) });
  });

  api.analytics.subscribe("product_added_to_cart", async (event: PixelEventsProductAddedToCart) => {
    const line = event.data?.cartLine;
    push(
      {
        n: "atc",
        ...(await base(event)),
        pid: short(line?.merchandise?.product?.id, 64),
        q: Number(line?.quantity) || 1,
        val: money(line?.cost?.totalAmount),
        cur: short(line?.cost?.totalAmount?.currencyCode, 3),
      },
      true,
    );
  });

  api.analytics.subscribe("checkout_started", async (event: PixelEventsCheckoutStarted) => {
    const checkout = event.data?.checkout;
    push({ n: "cs", ...(await base(event)), val: money(checkout?.totalPrice), cur: short(checkout?.currencyCode, 3) }, true);
  });

  api.analytics.subscribe("checkout_completed", async (event: PixelEventsCheckoutCompleted) => {
    const checkout = event.data?.checkout;
    const oid = short(checkout?.order?.id, 80) || short(checkout?.token, 80);
    if (!oid) return;
    const pids = (checkout?.lineItems || [])
      .map((li) => short(li?.variant?.product?.id, 64))
      .filter((id): id is string => Boolean(id))
      .slice(0, 50);
    push(
      {
        n: "co",
        ...(await base(event)),
        oid,
        val: money(checkout?.subtotalPrice) ?? money(checkout?.totalPrice),
        cur: short(checkout?.currencyCode, 3),
        pids,
      },
      true,
    );
  });

  // Published by the Solen theme runtime. Custom events can be forged from a browser console,
  // so the shape is checked here and again on the server.
  api.analytics.subscribe("solen:exposure", async (event: CustomEvent) => {
    const d = (event.customData || {}) as Record<string, unknown>;
    if (typeof d.s !== "string" || !SCOPE_ID.test(d.s)) return;
    if (d.k !== "x" && d.k !== "r") return;
    if (typeof d.a !== "string" || !/^[a-z0-9_-]{1,20}$/i.test(d.a)) return;
    if (typeof d.v !== "string" || !VALID_ID.test(d.v)) return;
    const g = (d.g && typeof d.g === "object" ? d.g : {}) as Record<string, unknown>;
    push(
      {
        n: "x",
        t: ts(event),
        v: d.v,
        c: short(event.clientId, 64),
        s: d.s,
        k: d.k,
        a: d.a,
        g: { d: short(g.d, 10), n: short(g.n, 10), s: short(g.s, 10), c: short(g.c, 2) },
        rev: typeof d.rev === "number" ? d.rev : undefined,
      },
      true,
    );
  });

  return true;
}
