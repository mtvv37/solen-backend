// Browser environment helpers: first-party ids, session storage, consent. Every access is
// guarded because storage can throw (Safari private mode, blocked cookies, sandboxed iframes).

import { classifySource, deviceFromWidth, type Source, type VisitorSegment } from "../../app/shared/segments";

export const VID_COOKIE = "_solen_vid";
export const FIRST_SEEN_COOKIE = "_solen_fs";
const SESSION_START = "solen_ss";
const SESSION_SOURCE = "solen_src";
const YEAR = 31536000;

export function readCookie(name: string): string | null {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

function writeCookie(name: string, value: string, maxAge: number): void {
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // ignore
  }
}

export function session(key: string, value?: string | null): string | null {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else if (value !== undefined) sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function randomId(): string {
  const bytes = new Uint8Array(12);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("");
}

const VALID_ID = /^[a-z0-9]{8,40}$/;

export function existingVisitorId(): string | null {
  const v = readCookie(VID_COOKIE);
  return v && VALID_ID.test(v) ? v : null;
}

/** Only called once analytics consent is known to be granted. */
export function ensureVisitorId(now = Date.now()): string {
  let v = existingVisitorId();
  if (!v) {
    v = randomId();
    writeCookie(VID_COOKIE, v, YEAR);
  }
  if (!readCookie(FIRST_SEEN_COOKIE)) writeCookie(FIRST_SEEN_COOKIE, String(now), YEAR);
  return v;
}

export function clearVisitorIds(): void {
  writeCookie(VID_COOKIE, "", 0);
  writeCookie(FIRST_SEEN_COOKIE, "", 0);
}

export function currentSegment(country: string | null, now = Date.now()): VisitorSegment {
  let start = Number(session(SESSION_START));
  if (!start) {
    start = now;
    session(SESSION_START, String(now));
  }
  const firstSeen = Number(readCookie(FIRST_SEEN_COOKIE)) || now;
  let source = session(SESSION_SOURCE) as Source | null;
  if (!source) {
    source = classifySource({ url: location.href, referrer: document.referrer, host: location.hostname });
    session(SESSION_SOURCE, source);
  }
  return {
    device: deviceFromWidth(window.innerWidth || document.documentElement.clientWidth || 0),
    visitor: firstSeen < start - 1000 ? "returning" : "new",
    source,
    country: country ? country.toUpperCase() : null,
  };
}

// ---------------------------------------------------------------------------
// Consent, through Shopify's Customer Privacy API.

interface CustomerPrivacy {
  analyticsProcessingAllowed?: () => boolean;
}

interface ShopifyGlobal {
  customerPrivacy?: CustomerPrivacy;
  loadFeatures?: (features: Array<{ name: string; version: string }>, cb: (error?: unknown) => void) => void;
  analytics?: { publish?: (name: string, data: Record<string, unknown>) => unknown };
}

export function shopifyGlobal(): ShopifyGlobal | undefined {
  return (window as unknown as { Shopify?: ShopifyGlobal }).Shopify;
}

/** true or false when the API answers, null while it is not loaded yet. */
export function consentNow(): boolean | null {
  const api = shopifyGlobal()?.customerPrivacy;
  if (!api?.analyticsProcessingAllowed) return null;
  try {
    return Boolean(api.analyticsProcessingAllowed());
  } catch {
    return null;
  }
}

/**
 * Calls back once Shopify says whether analytics processing is allowed:
 * true or false from the API, null when the API never answered (callers treat null as "not now").
 */
export function whenConsentKnown(callback: (allowed: boolean | null) => void, timeoutMs = 2500): void {
  let done = false;
  const finish = (allowed: boolean | null) => {
    if (done) return;
    done = true;
    callback(allowed);
  };
  const attempt = (): boolean => {
    const now = consentNow();
    if (now !== null) {
      finish(now);
      return true;
    }
    const S = shopifyGlobal();
    if (S?.loadFeatures) {
      try {
        S.loadFeatures([{ name: "consent-tracking-api", version: "0.1" }], (error) => finish(error ? null : consentNow()));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };
  if (!attempt()) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => attempt() || finish(null), { once: true });
    } else {
      finish(null);
    }
  }
  setTimeout(() => finish(null), timeoutMs);
}

/** The consent decision carried by Shopify's `visitorConsentCollected` document event. */
export function consentFromEvent(event: Event): boolean | null {
  const detail = (event as CustomEvent<{ analyticsAllowed?: boolean }>).detail;
  if (detail && typeof detail.analyticsAllowed === "boolean") return detail.analyticsAllowed;
  return consentNow();
}
