// Signed, short-lived preview tokens. The storefront asks the app proxy for the draft's
// changes with this token; without a valid signature nothing is returned.

import { createHmac, timingSafeEqual } from "node:crypto";

export interface PreviewClaims {
  shop: string;
  /** Experiment id. */
  e: string;
  /** Arm key. */
  a: string;
  /** Expiry, epoch seconds. */
  x: number;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signPreview(claims: Omit<PreviewClaims, "x">, secret: string, ttlSeconds = 2 * 3600, now = Date.now()): string {
  if (!secret) throw new Error("missing_secret");
  const payload = Buffer.from(JSON.stringify({ ...claims, x: Math.floor(now / 1000) + ttlSeconds })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyPreview(token: string, secret: string, now = Date.now()): PreviewClaims | null {
  if (!secret || typeof token !== "string" || token.length > 1000) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as PreviewClaims;
    if (typeof claims.x !== "number" || claims.x * 1000 < now) return null;
    if (typeof claims.shop !== "string" || typeof claims.e !== "string" || typeof claims.a !== "string") return null;
    return claims;
  } catch {
    return null;
  }
}

/** Where to open the preview: the experiment's path if it has one, else the home page. */
export function previewUrl(shop: string, pathFilter: string | null, token: string): string {
  const path = pathFilter && pathFilter.startsWith("/") ? pathFilter : "/";
  const url = new URL(`https://${shop}${path}`);
  url.searchParams.set("solen_preview", token);
  return url.toString();
}
