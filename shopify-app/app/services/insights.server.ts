import { Prisma } from "@prisma/client";
import db from "../db.server";
import type { FunnelRow } from "../lib/insights";
import { getShop } from "./shops.server";

const DAY_MS = 86_400_000;

/** Funnel rows grouped by segment over the last `days` days. Visitors are counted once per group. */
export async function funnelRows(shopId: string, days: number, now = new Date()): Promise<FunnelRow[]> {
  const since = new Date(now.getTime() - days * DAY_MS);
  const rows = await db.$queryRaw<
    Array<{
      device: string | null;
      source: string | null;
      visitorType: string | null;
      visitors: bigint;
      productViewers: bigint;
      carts: bigint;
      checkouts: bigint;
      buyers: bigint;
      revenueCents: bigint | null;
    }>
  >(Prisma.sql`
    SELECT "device", "source", "visitorType",
      COUNT(DISTINCT "visitorId") AS "visitors",
      COUNT(DISTINCT CASE WHEN "viewedProduct" THEN "visitorId" END) AS "productViewers",
      COUNT(DISTINCT CASE WHEN "addedToCart" THEN "visitorId" END) AS "carts",
      COUNT(DISTINCT CASE WHEN "startedCheckout" THEN "visitorId" END) AS "checkouts",
      COUNT(DISTINCT CASE WHEN "purchased" THEN "visitorId" END) AS "buyers",
      SUM("revenueCents") AS "revenueCents"
    FROM "VisitorDay"
    WHERE "shopId" = ${shopId} AND "day" >= ${since}
    GROUP BY 1, 2, 3`);
  return rows.map((r) => ({
    device: r.device,
    source: r.source,
    visitorType: r.visitorType,
    visitors: Number(r.visitors),
    productViewers: Number(r.productViewers),
    carts: Number(r.carts),
    checkouts: Number(r.checkouts),
    buyers: Number(r.buyers),
    revenueCents: Number(r.revenueCents ?? 0),
  }));
}

export async function topProducts(shopId: string, days: number, take = 10, now = new Date()) {
  const since = new Date(now.getTime() - days * DAY_MS);
  const rows = await db.productDay.groupBy({
    by: ["productId"],
    where: { shopId, day: { gte: since } },
    _sum: { views: true, addToCarts: true, purchases: true },
    orderBy: { _sum: { views: "desc" } },
    take,
  });
  const titles = await db.productDay.findMany({
    where: { shopId, productId: { in: rows.map((r) => r.productId) }, title: { not: null } },
    select: { productId: true, title: true },
    distinct: ["productId"],
  });
  return rows.map((r) => {
    const views = r._sum.views ?? 0;
    const carts = r._sum.addToCarts ?? 0;
    const purchases = r._sum.purchases ?? 0;
    return {
      productId: r.productId,
      title: titles.find((t) => t.productId === r.productId)?.title ?? r.productId,
      views,
      carts,
      purchases,
      cartRate: views ? carts / views : 0,
      purchaseRate: views ? purchases / views : 0,
    };
  });
}

/** Daily unique visitors over the window: how much signal the store produces. */
export async function dailyTraffic(shopId: string, days: number, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - days * DAY_MS);
  const count = await db.visitorDay.count({ where: { shopId, day: { gte: since } } });
  return count / days;
}

/** What the test form needs to estimate a test's duration: the last 30 days of funnel rows (no revenue)
 * and the shop's minimum and maximum durations. */
export async function estimateInputs(shopId: string, now = new Date()) {
  const days = 30;
  const [rows, shop] = await Promise.all([funnelRows(shopId, days, now), getShop(shopId)]);
  return { rows: rows.map((r) => ({ ...r, revenueCents: 0 })), days, minDays: shop.minDays, maxDays: shop.maxDays };
}
