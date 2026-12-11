// Per-arm counts for an experiment or rollout, read from visitor-level allocations.

import db from "../db.server";
import type { Metric } from "../lib/experiment-input";
import type { ArmCounts } from "../lib/stats";

const FIELD: Record<Metric, "convertedAt" | "addToCartAt" | "checkoutAt"> = {
  order: "convertedAt",
  add_to_cart: "addToCartAt",
  checkout: "checkoutAt",
};

export interface ArmSummary extends ArmCounts {
  orders: number;
  revenueCents: number;
}

export async function armCounts(scopeId: string, metric: Metric, arms: string[]): Promise<ArmSummary[]> {
  const field = FIELD[metric];
  const [all, converted] = await Promise.all([
    db.allocation.groupBy({ by: ["arm"], where: { scopeId }, _count: { _all: true }, _sum: { orders: true, revenueCents: true } }),
    db.allocation.groupBy({ by: ["arm"], where: { scopeId, [field]: { not: null } }, _count: { _all: true } }),
  ]);
  return arms.map((key) => {
    const a = all.find((r) => r.arm === key);
    const c = converted.find((r) => r.arm === key);
    return {
      key,
      visitors: a?._count._all ?? 0,
      conversions: c?._count._all ?? 0,
      orders: a?._sum.orders ?? 0,
      revenueCents: a?._sum.revenueCents ?? 0,
    };
  });
}

export type Dimension = "device" | "visitorType" | "source";

/** Same counts split by one segment dimension, to see where an effect comes from. */
export async function armCountsBy(scopeId: string, metric: Metric, dimension: Dimension) {
  const field = FIELD[metric];
  const [all, converted] = await Promise.all([
    db.allocation.groupBy({ by: ["arm", dimension], where: { scopeId }, _count: { _all: true } }),
    db.allocation.groupBy({ by: ["arm", dimension], where: { scopeId, [field]: { not: null } }, _count: { _all: true } }),
  ]);
  return all.map((r) => {
    const value = (r as Record<string, unknown>)[dimension] as string | null;
    const c = converted.find((x) => x.arm === r.arm && (x as Record<string, unknown>)[dimension] === value);
    return { arm: r.arm, value: value ?? "unknown", visitors: r._count._all, conversions: c?._count._all ?? 0 };
  });
}

/** Unique visitors per day for a scope, to estimate how long a test needs. */
export async function dailyVisitors(scopeId: string, since: Date): Promise<number> {
  const count = await db.allocation.count({ where: { scopeId, firstSeenAt: { gte: since } } });
  const days = Math.max(1, (Date.now() - since.getTime()) / 86_400_000);
  return count / days;
}
