import { randomBytes } from "node:crypto";
import type { Shop } from "@prisma/client";
import db from "../db.server";
import { gql, userErrorMessage, type AdminLike, type UserError } from "./admin-api.server";
import { AUTONOMY_LEVELS, type Autonomy } from "../lib/autonomy";
import { audit } from "./audit.server";

export function newWriteKey(): string {
  return randomBytes(24).toString("base64url");
}

export async function ensureShop(shop: string): Promise<Shop> {
  return db.shop.upsert({
    where: { id: shop },
    create: { id: shop, writeKey: newWriteKey() },
    update: { uninstalledAt: null },
  });
}

export async function getShop(shop: string): Promise<Shop> {
  return (await db.shop.findUnique({ where: { id: shop } })) ?? ensureShop(shop);
}

// The collect endpoint resolves the write key on every request: cache it briefly.
const keyCache = new Map<string, { shopId: string | null; at: number }>();
const KEY_TTL_MS = 60_000;

export async function shopIdForWriteKey(key: string, now = Date.now()): Promise<string | null> {
  const hit = keyCache.get(key);
  if (hit && now - hit.at < KEY_TTL_MS) return hit.shopId;
  const shop = await db.shop.findUnique({ where: { writeKey: key }, select: { id: true, uninstalledAt: true } });
  const shopId = shop && !shop.uninstalledAt ? shop.id : null;
  if (keyCache.size > 5000) keyCache.clear();
  keyCache.set(key, { shopId, at: now });
  return shopId;
}

export function forgetWriteKeys(): void {
  keyCache.clear();
}

export async function ensureAppInstallationId(admin: AdminLike, shop: Shop): Promise<string> {
  if (shop.appInstallationId) return shop.appInstallationId;
  const data = await gql<{ currentAppInstallation: { id: string } }>(admin, `#graphql
    query SolenAppInstallation { currentAppInstallation { id } }`);
  const id = data.currentAppInstallation.id;
  await db.shop.update({ where: { id: shop.id }, data: { appInstallationId: id } });
  return id;
}

const PIXEL_QUERY = `#graphql
  query SolenWebPixel { webPixel { id settings } }`;
const PIXEL_CREATE = `#graphql
  mutation SolenWebPixelCreate($webPixel: WebPixelInput!) {
    webPixelCreate(webPixel: $webPixel) { userErrors { field message code } webPixel { id settings } }
  }`;
const PIXEL_UPDATE = `#graphql
  mutation SolenWebPixelUpdate($id: ID!, $webPixel: WebPixelInput!) {
    webPixelUpdate(id: $id, webPixel: $webPixel) { userErrors { field message code } webPixel { id settings } }
  }`;

type PixelPayload = { userErrors: UserError[]; webPixel: { id: string; settings: string } | null };

/** Creates (or updates) the shop's Solen web pixel with its write key and the collect endpoint. */
export async function connectPixel(admin: AdminLike, shop: Shop, appUrl: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const settings = JSON.stringify({ writeKey: shop.writeKey, endpoint: `${appUrl.replace(/\/$/, "")}/collect` });
  let existing: { id: string } | null = null;
  try {
    existing = (await gql<{ webPixel: { id: string } | null }>(admin, PIXEL_QUERY)).webPixel;
  } catch {
    existing = null; // no pixel yet: the query errors until one exists
  }
  let payload: PixelPayload;
  if (existing?.id) {
    payload = (await gql<{ webPixelUpdate: PixelPayload }>(admin, PIXEL_UPDATE, { id: existing.id, webPixel: { settings } })).webPixelUpdate;
  } else {
    payload = (await gql<{ webPixelCreate: PixelPayload }>(admin, PIXEL_CREATE, { webPixel: { settings } })).webPixelCreate;
  }
  const error = userErrorMessage(payload.userErrors);
  if (error || !payload.webPixel) return { ok: false, error: error ?? "no_pixel" };
  await db.shop.update({ where: { id: shop.id }, data: { pixelId: payload.webPixel.id } });
  return { ok: true };
}

export async function markUninstalled(shop: string): Promise<void> {
  await db.session.deleteMany({ where: { shop } });
  await db.shop.updateMany({ where: { id: shop }, data: { uninstalledAt: new Date(), pixelId: null, appInstallationId: null } });
  forgetWriteKeys();
}

/** shop/redact (48h after uninstall) and manual deletion: remove everything we hold for the shop. */
export async function deleteShopData(shop: string): Promise<void> {
  await db.$transaction([
    db.allocation.deleteMany({ where: { shopId: shop } }),
    db.visitorDay.deleteMany({ where: { shopId: shop } }),
    db.productDay.deleteMany({ where: { shopId: shop } }),
    db.visitorAlias.deleteMany({ where: { shopId: shop } }),
    db.orderSeen.deleteMany({ where: { shopId: shop } }),
    db.session.deleteMany({ where: { shop } }),
    db.shop.deleteMany({ where: { id: shop } }), // cascades to experiments, variants, rollouts, audit
  ]);
  forgetWriteKeys();
}

export { AUTONOMY_LEVELS, type Autonomy };

export interface SettingsInput {
  autonomy: Autonomy;
  confidence: number;
  minVisitors: number;
  minConversions: number;
  minDays: number;
  maxDays: number;
  holdbackPercent: number;
  protectedSelectors: string[];
  retentionDays: number;
}

export function validateSettings(raw: Record<string, unknown>): { ok: true; value: SettingsInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const int = (key: string, min: number, max: number): number => {
    const n = Number(raw[key]);
    if (!Number.isInteger(n) || n < min || n > max) errors[key] = `between_${min}_${max}`;
    return n;
  };
  const autonomy = String(raw.autonomy) as Autonomy;
  if (!AUTONOMY_LEVELS.includes(autonomy)) errors.autonomy = "invalid";
  const confidence = Number(raw.confidence);
  if (![0.9, 0.95, 0.99].includes(confidence)) errors.confidence = "invalid";
  const value: SettingsInput = {
    autonomy,
    confidence,
    minVisitors: int("minVisitors", 100, 100000),
    minConversions: int("minConversions", 5, 10000),
    minDays: int("minDays", 7, 60),
    maxDays: int("maxDays", 14, 120),
    holdbackPercent: int("holdbackPercent", 0, 20),
    retentionDays: int("retentionDays", 30, 365),
    protectedSelectors: (Array.isArray(raw.protectedSelectors) ? raw.protectedSelectors : String(raw.protectedSelectors ?? "").split("\n"))
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 50),
  };
  if (value.maxDays < value.minDays) errors.maxDays = "below_min_days";
  if (value.protectedSelectors.some((s) => s.length > 200 || /[<{};]/.test(s))) errors.protectedSelectors = "invalid";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export async function updateSettings(shop: string, input: SettingsInput, actor: "merchant" | "solen" = "merchant"): Promise<void> {
  const before = await getShop(shop);
  await db.shop.update({ where: { id: shop }, data: input });
  await audit(shop, actor, "settings.updated", null, {
    autonomy: before.autonomy === input.autonomy ? undefined : { from: before.autonomy, to: input.autonomy },
  });
}

export async function setPaused(shop: string, paused: boolean, actor: "merchant" | "solen" = "merchant"): Promise<void> {
  await db.shop.update({ where: { id: shop }, data: { paused } });
  await audit(shop, actor, paused ? "kill_switch.on" : "kill_switch.off", null, null);
}
