// Ingestion of pixel events. Public input: everything is validated, clamped and capped.
// Stores no personal data: random visitor ids, page types, segments, product ids, order totals.

import { createHash } from "node:crypto";
import { z } from "zod";
import db from "../db.server";
import { DEVICES, SOURCES, VISITOR_TYPES } from "../shared/segments";

const visitorId = z.string().regex(/^[a-z0-9]{8,40}$/);
const base = {
  t: z.number().int().positive(),
  v: visitorId.optional(),
  c: z.string().min(1).max(64).optional(),
};
const amount = z.number().nonnegative().max(10_000_000).optional();
const currency = z.string().regex(/^[A-Z]{3}$/).optional();

const pageView = z.object({ n: z.literal("pv"), ...base, pt: z.string().max(16), d: z.enum(DEVICES), s: z.enum(SOURCES), nv: z.union([z.literal(0), z.literal(1)]) });
const productView = z.object({ n: z.literal("pr"), ...base, pid: z.string().min(1).max(64), ti: z.string().max(120).optional() });
const addToCart = z.object({ n: z.literal("atc"), ...base, pid: z.string().max(64).optional(), q: z.number().int().min(1).max(999), val: amount, cur: currency });
const checkoutStarted = z.object({ n: z.literal("cs"), ...base, val: amount, cur: currency });
const checkoutCompleted = z.object({
  n: z.literal("co"),
  ...base,
  oid: z.string().min(1).max(80),
  val: amount,
  cur: currency,
  pids: z.array(z.string().max(64)).max(50).default([]),
});
const exposure = z.object({
  n: z.literal("x"),
  t: base.t,
  v: visitorId,
  c: base.c,
  s: z.string().regex(/^[a-z0-9]{6,40}$/i),
  k: z.enum(["x", "r"]),
  a: z.string().regex(/^[a-z0-9_-]{1,20}$/i),
  g: z
    .object({
      d: z.enum(DEVICES).optional(),
      n: z.enum(VISITOR_TYPES).optional(),
      s: z.enum(SOURCES).optional(),
      c: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
    })
    .default({}),
  rev: z.number().optional(),
});

export const collectEvent = z.discriminatedUnion("n", [pageView, productView, addToCart, checkoutStarted, checkoutCompleted, exposure]);
export type CollectEvent = z.infer<typeof collectEvent>;

const body = z.object({ k: z.string().min(16).max(64), e: z.array(z.unknown()).min(1).max(50) });

export const MAX_BODY_BYTES = 64 * 1024;

/** Parses a raw request body. Invalid events are dropped one by one, not the whole batch. */
export function parseCollectBody(text: string): { key: string; events: CollectEvent[]; dropped: number } | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = body.safeParse(json);
  if (!parsed.success) return null;
  const events: CollectEvent[] = [];
  for (const raw of parsed.data.e) {
    const r = collectEvent.safeParse(raw);
    if (r.success) events.push(r.data);
  }
  return { key: parsed.data.k, events, dropped: parsed.data.e.length - events.length };
}

const DAY_MS = 86_400_000;

/** Trust the browser clock only within 48h of ours. */
export function clampTime(t: number, now: number): number {
  return Math.abs(t - now) > 2 * DAY_MS ? now : t;
}

export function utcDay(t: number): Date {
  const d = new Date(t);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function cents(value: number | undefined): number {
  return value === undefined ? 0 : Math.round(value * 100);
}

/** Visitors seen only through Shopify's client id (no Solen cookie) get a stable derived id. */
function derivedId(clientId: string): string {
  return `c${createHash("sha256").update(clientId).digest("hex").slice(0, 24)}`;
}

// Exposure validation: the scope must be a running experiment (with that arm) or an active rollout.
const scopeCache = new Map<string, { arms: Set<string> | null; at: number }>();
const SCOPE_TTL_MS = 30_000;

async function scopeArms(shopId: string, scopeId: string, kind: "x" | "r", now: number): Promise<Set<string> | null> {
  const key = `${shopId}:${kind}:${scopeId}`;
  const hit = scopeCache.get(key);
  if (hit && now - hit.at < SCOPE_TTL_MS) return hit.arms;
  let arms: Set<string> | null = null;
  if (kind === "x") {
    const exp = await db.experiment.findFirst({ where: { id: scopeId, shopId, status: "running" }, include: { variants: { select: { key: true } } } });
    arms = exp ? new Set(exp.variants.map((v) => v.key)) : null;
  } else {
    const ro = await db.rollout.findFirst({ where: { id: scopeId, shopId, status: "active" }, select: { id: true } });
    arms = ro ? new Set(["on", "holdback"]) : null;
  }
  if (scopeCache.size > 10000) scopeCache.clear();
  scopeCache.set(key, { arms, at: now });
  return arms;
}

export function forgetScopes(): void {
  scopeCache.clear();
}

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "P2002");
}

const LAST_EVENT_EVERY_MS = 60_000;

export async function ingest(shopId: string, events: CollectEvent[], nowMs = Date.now()): Promise<{ stored: number }> {
  let stored = 0;
  const aliasDone = new Set<string>();

  const resolveVisitor = async (ev: { v?: string; c?: string }): Promise<string | null> => {
    if (ev.v) {
      if (ev.c && !aliasDone.has(ev.c)) {
        aliasDone.add(ev.c);
        await db.visitorAlias.upsert({
          where: { shopId_clientId: { shopId, clientId: ev.c } },
          create: { shopId, clientId: ev.c, visitorId: ev.v },
          update: { visitorId: ev.v },
        });
      }
      return ev.v;
    }
    if (!ev.c) return null;
    const alias = await db.visitorAlias.findUnique({ where: { shopId_clientId: { shopId, clientId: ev.c } } });
    return alias?.visitorId ?? derivedId(ev.c);
  };

  for (const ev of events) {
    const t = clampTime(ev.t, nowMs);
    const at = new Date(t);
    const day = utcDay(t);
    const vid = await resolveVisitor(ev);
    if (!vid) continue;
    const dayKey = { shopId_day_visitorId: { shopId, day, visitorId: vid } };

    switch (ev.n) {
      case "pv":
        // Atomic, and fills the segment even if a product view created the row first.
        await db.$executeRaw`
          INSERT INTO "VisitorDay" ("shopId", "day", "visitorId", "device", "source", "visitorType", "pageViews")
          VALUES (${shopId}, ${day}::date, ${vid}, ${ev.d}, ${ev.s}, ${ev.nv ? "new" : "returning"}, 1)
          ON CONFLICT ("shopId", "day", "visitorId") DO UPDATE SET
            "pageViews" = "VisitorDay"."pageViews" + 1,
            "device" = COALESCE("VisitorDay"."device", EXCLUDED."device"),
            "source" = COALESCE("VisitorDay"."source", EXCLUDED."source"),
            "visitorType" = COALESCE("VisitorDay"."visitorType", EXCLUDED."visitorType")`;
        break;
      case "pr":
        await db.visitorDay.upsert({ where: dayKey, create: { shopId, day, visitorId: vid, viewedProduct: true }, update: { viewedProduct: true } });
        await db.productDay.upsert({
          where: { shopId_day_productId: { shopId, day, productId: ev.pid } },
          create: { shopId, day, productId: ev.pid, title: ev.ti, views: 1 },
          update: { views: { increment: 1 }, ...(ev.ti ? { title: ev.ti } : {}) },
        });
        break;
      case "atc":
        await db.visitorDay.upsert({ where: dayKey, create: { shopId, day, visitorId: vid, addedToCart: true }, update: { addedToCart: true } });
        if (ev.pid) {
          await db.productDay.upsert({
            where: { shopId_day_productId: { shopId, day, productId: ev.pid } },
            create: { shopId, day, productId: ev.pid, addToCarts: 1 },
            update: { addToCarts: { increment: 1 } },
          });
        }
        await db.allocation.updateMany({ where: { shopId, visitorId: vid, addToCartAt: null, firstSeenAt: { lte: at } }, data: { addToCartAt: at } });
        break;
      case "cs":
        await db.visitorDay.upsert({ where: dayKey, create: { shopId, day, visitorId: vid, startedCheckout: true }, update: { startedCheckout: true } });
        await db.allocation.updateMany({ where: { shopId, visitorId: vid, checkoutAt: null, firstSeenAt: { lte: at } }, data: { checkoutAt: at } });
        break;
      case "co": {
        try {
          await db.orderSeen.create({ data: { shopId, orderId: ev.oid } });
        } catch (err) {
          if (isUniqueViolation(err)) continue; // already counted
          throw err;
        }
        const revenue = cents(ev.val);
        await db.visitorDay.upsert({
          where: dayKey,
          create: { shopId, day, visitorId: vid, purchased: true, revenueCents: revenue },
          update: { purchased: true, revenueCents: { increment: revenue } },
        });
        for (const pid of new Set(ev.pids)) {
          await db.productDay.upsert({
            where: { shopId_day_productId: { shopId, day, productId: pid } },
            create: { shopId, day, productId: pid, purchases: 1 },
            update: { purchases: { increment: 1 } },
          });
        }
        await db.allocation.updateMany({ where: { shopId, visitorId: vid, convertedAt: null, firstSeenAt: { lte: at } }, data: { convertedAt: at } });
        await db.allocation.updateMany({
          where: { shopId, visitorId: vid, firstSeenAt: { lte: at } },
          data: { orders: { increment: 1 }, revenueCents: { increment: revenue } },
        });
        break;
      }
      case "x": {
        const arms = await scopeArms(shopId, ev.s, ev.k, nowMs);
        if (!arms || !arms.has(ev.a)) continue;
        // First exposure wins: a visitor stays in the arm they first saw.
        await db.allocation.createMany({
          data: [
            {
              scopeId: ev.s,
              visitorId: vid,
              shopId,
              kind: ev.k,
              arm: ev.a,
              firstSeenAt: at,
              device: ev.g.d ?? null,
              visitorType: ev.g.n ?? null,
              source: ev.g.s ?? null,
              country: ev.g.c ?? null,
            },
          ],
          skipDuplicates: true,
        });
        break;
      }
    }
    stored++;
  }
  if (stored) {
    // At most one write a minute per shop, whatever the traffic.
    const now = new Date(nowMs);
    await db.shop.updateMany({
      where: { id: shopId, OR: [{ lastEventAt: null }, { lastEventAt: { lt: new Date(nowMs - LAST_EVENT_EVERY_MS) } }] },
      data: { lastEventAt: now },
    });
  }
  return { stored };
}

// Rate limiting per write key, in memory (one instance). Use a shared store behind several instances.
const buckets = new Map<string, { tokens: number; at: number }>();
const RATE_PER_MINUTE = 600;

export function allowRequest(key: string, now = Date.now()): boolean {
  const b = buckets.get(key) ?? { tokens: RATE_PER_MINUTE, at: now };
  b.tokens = Math.min(RATE_PER_MINUTE, b.tokens + ((now - b.at) / 60_000) * RATE_PER_MINUTE);
  b.at = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  if (buckets.size > 20000) buckets.clear();
  buckets.set(key, b);
  return true;
}
