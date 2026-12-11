// Solen storefront runtime. Runs inline in <head> from the theme app embed.
// Order of priorities: never break the store, respect consent, never change a page the
// visitor is already looking at, then apply the assigned variant as early as possible.

import { inHoldback, inTraffic, pickArm } from "../../app/shared/hash";
import { opSelectors, type Op } from "../../app/shared/ops";
import { appliesToPage, isExcludedPath, type RuntimeConfig } from "../../app/shared/runtime-config";
import { matchSegment, pageTypeFromTemplate, type PageType, type VisitorSegment } from "../../app/shared/segments";
import { Applier, selectorExists } from "./apply";
import {
  clearVisitorIds,
  consentFromEvent,
  consentNow,
  currentSegment,
  ensureVisitorId,
  existingVisitorId,
  session,
  shopifyGlobal,
  whenConsentKnown,
} from "./env";

export interface PageData {
  cfg: RuntimeConfig | null;
  /** Liquid template.name */
  t: string | null;
  /** Liquid localization.country.iso_code */
  c: string | null;
  /** Liquid routes.root_url, for market subfolders like /fr */
  r: string | null;
  /** URL of the preview script asset. */
  pv?: string | null;
}

export interface Page {
  type: PageType | null;
  path: string;
}

export interface Exposure {
  /** Experiment or rollout id. */
  s: string;
  /** x = experiment, r = rollout. */
  k: "x" | "r";
  /** Arm: variant key, or "on" / "holdback" for rollouts. */
  a: string;
  /** Selectors that must exist on the page for the visit to count as exposed. */
  sel: string[];
}

export const EXPOSURE_EVENT = "solen:exposure";
export const ANTI_FLICKER_MS = 1000;
const PREVIEW_KEY = "solen_preview";

const debug = typeof location !== "undefined" && /[?&]solen_debug=1/.test(location.search);
function log(...args: unknown[]): void {
  if (debug) console.info("[solen]", ...args);
}

declare global {
  interface Window {
    __solen?: { rev: number; vid: string; seg: VisitorSegment; exposures: Array<Omit<Exposure, "sel">>; revert: () => void };
  }
}

export function readPageData(): PageData | null {
  const el = document.getElementById("solen-data");
  if (!el) return null;
  try {
    return JSON.parse(el.textContent || "null") as PageData;
  } catch {
    return null;
  }
}

function unique(list: string[]): string[] {
  return Array.from(new Set(list));
}

/** Pure decision: which changes this visitor gets on this page, and which exposures to report. */
export function decide(cfg: RuntimeConfig, page: Page, vid: string, seg: VisitorSegment): { exposures: Exposure[]; ops: Array<[string, Op[]]> } {
  const exposures: Exposure[] = [];
  const ops: Array<[string, Op[]]> = [];
  // Rollouts first: a running experiment on the same element wins over an older rollout.
  for (const r of cfg.r || []) {
    if (!appliesToPage(r, page) || !matchSegment(r.seg, seg)) continue;
    const held = inHoldback(vid, r.salt, r.hb);
    if (!held && r.o.length) ops.push([r.id, r.o]);
    exposures.push({ s: r.id, k: "r", a: held ? "holdback" : "on", sel: unique(r.o.flatMap(opSelectors)) });
  }
  for (const e of cfg.x || []) {
    if (!appliesToPage(e, page) || !matchSegment(e.seg, seg) || !inTraffic(vid, e.salt, e.tr)) continue;
    const arm = pickArm(vid, e.salt, e.arms.map(({ k, w }) => ({ k, w })));
    if (!arm) continue;
    const armOps = e.arms.find((a) => a.k === arm)?.o || [];
    if (armOps.length) ops.push([e.id, armOps]);
    // Same trigger for every arm, so control and variants count visitors the same way.
    exposures.push({ s: e.id, k: "x", a: arm, sel: unique(e.arms.flatMap((a) => a.o.flatMap(opSelectors))) });
  }
  return { exposures, ops };
}

let flickerSeq = 0;

/** Hide only the targeted elements (opacity, so no layout shift) until released or timed out. */
export function antiFlicker(selectors: string[], timeoutMs = ANTI_FLICKER_MS): () => void {
  const valid = unique(selectors).filter((s) => {
    try {
      document.querySelector(s);
      return true;
    } catch {
      return false;
    }
  });
  if (!valid.length) return () => undefined;
  const cls = `solen-wait-${++flickerSeq}`;
  const style = document.createElement("style");
  style.setAttribute("data-solen", "wait");
  style.textContent = valid.map((s) => `html.${cls} :is(${s}){opacity:0!important}`).join("");
  (document.head || document.documentElement).appendChild(style);
  document.documentElement.classList.add(cls);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    document.documentElement.classList.remove(cls);
    style.remove();
  };
  setTimeout(release, timeoutMs);
  return release;
}

function onReady(fn: () => void): void {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(() => fn()), { once: true });
  } else {
    fn();
  }
}

/** Sends exposures through Shopify's customer events, picked up by the Solen web pixel. */
class ExposureQueue {
  private pending: Exposure[];
  private tries = 0;

  constructor(
    exposures: Exposure[],
    private vid: string,
    private seg: VisitorSegment,
    private rev: number,
  ) {
    this.pending = exposures.slice();
  }

  check(): void {
    if (!this.pending.length) return;
    // Called as a method: Shopify's analytics object may rely on `this`.
    const analytics = shopifyGlobal()?.analytics;
    this.pending = this.pending.filter((x) => {
      if (x.sel.length && !x.sel.some(selectorExists)) return true; // target not on the page (yet)
      if (!analytics?.publish) return true;
      try {
        analytics.publish(EXPOSURE_EVENT, {
          s: x.s,
          k: x.k,
          a: x.a,
          v: this.vid,
          g: { d: this.seg.device, n: this.seg.visitor, s: this.seg.source, c: this.seg.country },
          rev: this.rev,
        });
        log("exposure", x.s, x.a);
        return false;
      } catch {
        return true;
      }
    });
  }

  /** Shopify's analytics object can arrive after DOMContentLoaded: retry for a few seconds. */
  retry(): void {
    if (!this.pending.length || this.tries++ > 25) return;
    setTimeout(() => {
      this.check();
      this.retry();
    }, 400);
  }
}

export function start(cfg: RuntimeConfig, page: Page, country: string | null): void {
  const vid = ensureVisitorId();
  const seg = currentSegment(country);
  const { exposures, ops } = decide(cfg, page, vid, seg);
  log("visitor", vid, seg, exposures);
  if (!exposures.length) return;

  const applier = new Applier();
  for (const [scope, list] of ops) applier.add(scope, list);
  const release = antiFlicker(ops.flatMap(([, list]) => list.map((o) => o.s)));
  const queue = new ExposureQueue(exposures, vid, seg, cfg.rev);
  applier.onPass(() => queue.check());
  applier.start();
  onReady(() => {
    applier.run();
    release();
    queue.check();
    queue.retry();
  });

  document.addEventListener("visitorConsentCollected", (event) => {
    if (consentFromEvent(event) === false) {
      applier.revertAll();
      clearVisitorIds();
    }
  });

  window.__solen = {
    rev: cfg.rev,
    vid,
    seg,
    exposures: exposures.map(({ s, k, a }) => ({ s, k, a })),
    revert: () => applier.revertAll(),
  };
}

// ---------------------------------------------------------------------------
// Preview: the merchant opens the store with ?solen_preview=<signed token> from the admin.
// The preview code is a separate theme asset, loaded only in that case.

export function previewToken(): string | null {
  const m = location.search.match(/[?&]solen_preview=([^&#]*)/);
  if (m) {
    const token = decodeURIComponent(m[1]);
    if (!token || token === "off") {
      session(PREVIEW_KEY, null);
      return null;
    }
    session(PREVIEW_KEY, token);
    return token;
  }
  return session(PREVIEW_KEY);
}

function loadPreview(src: string | null | undefined): void {
  if (!src) return;
  const s = document.createElement("script");
  s.src = src;
  s.defer = true;
  (document.head || document.documentElement).appendChild(s);
}

// ---------------------------------------------------------------------------

export function boot(): void {
  const data = readPageData();
  if (!data) return;
  const path = location.pathname;
  if (isExcludedPath(path)) return;
  const page: Page = { type: pageTypeFromTemplate(data.t), path };

  if (previewToken()) {
    loadPreview(data.pv);
    return;
  }

  const cfg = data.cfg;
  if (!cfg || cfg.paused) return;
  const relevantX = (cfg.x || []).filter((e) => appliesToPage(e, page));
  const relevantR = (cfg.r || []).filter((r) => appliesToPage(r, page));
  if (!relevantX.length && !relevantR.length) return;

  // A visitor id exists only if consent was granted earlier: apply now, re-check in the background.
  if (existingVisitorId() && consentNow() !== false) {
    start(cfg, page, data.c);
    whenConsentKnown((allowed) => {
      if (allowed === false) {
        window.__solen?.revert();
        clearVisitorIds();
      }
    });
    return;
  }

  const now = consentNow();
  if (now === false) {
    clearVisitorIds();
    return;
  }
  if (now === true) {
    start(cfg, page, data.c);
    return;
  }

  // Consent API not loaded yet: hide the targets for at most ANTI_FLICKER_MS. If the answer comes
  // later than that, this page stays as it is and the next page gets the variant.
  const targets = [
    ...relevantX.flatMap((e) => e.arms.flatMap((a) => a.o.map((o) => o.s))),
    ...relevantR.flatMap((r) => r.o.map((o) => o.s)),
  ];
  const release = antiFlicker(targets);
  const t0 = Date.now();
  whenConsentKnown((allowed) => {
    if (allowed === true) {
      if (Date.now() - t0 < ANTI_FLICKER_MS) start(cfg, page, data.c);
      else ensureVisitorId();
    } else if (allowed === false) {
      clearVisitorIds();
    }
    release();
  });
}
