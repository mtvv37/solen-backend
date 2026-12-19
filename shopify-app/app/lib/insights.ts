// "What converts": the funnel by segment, and the segments where visitors leak much more than
// the others. Observations only. A leak is a place worth testing, not a diagnosis.

import { daysToDetect } from "./stats";

export interface FunnelRow {
  device: string | null;
  source: string | null;
  visitorType: string | null;
  visitors: number;
  productViewers: number;
  carts: number;
  checkouts: number;
  buyers: number;
  revenueCents: number;
}

export interface FunnelStats {
  visitors: number;
  productViewers: number;
  carts: number;
  checkouts: number;
  buyers: number;
  revenueCents: number;
  rates: { product: number; cart: number; checkout: number; order: number; overall: number };
}

export type Step = "visit_to_product" | "product_to_cart" | "cart_to_checkout" | "checkout_to_order";
export type Dimension = "device" | "source" | "visitorType";

export interface Leak {
  dimension: Dimension;
  value: string;
  step: Step;
  rate: number;
  otherRate: number;
  base: number;
  /** Visitors who would have moved to the next step at the other segments' rate. */
  lost: number;
  z: number;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

export function summarize(rows: FunnelRow[]): FunnelStats {
  const t = rows.reduce(
    (acc, r) => ({
      visitors: acc.visitors + r.visitors,
      productViewers: acc.productViewers + r.productViewers,
      carts: acc.carts + r.carts,
      checkouts: acc.checkouts + r.checkouts,
      buyers: acc.buyers + r.buyers,
      revenueCents: acc.revenueCents + r.revenueCents,
    }),
    { visitors: 0, productViewers: 0, carts: 0, checkouts: 0, buyers: 0, revenueCents: 0 },
  );
  return {
    ...t,
    rates: {
      product: ratio(t.productViewers, t.visitors),
      cart: ratio(t.carts, t.productViewers),
      checkout: ratio(t.checkouts, t.carts),
      order: ratio(t.buyers, t.checkouts),
      overall: ratio(t.buyers, t.visitors),
    },
  };
}

export function breakdown(rows: FunnelRow[], dimension: Dimension): Array<{ value: string; stats: FunnelStats }> {
  const groups = new Map<string, FunnelRow[]>();
  for (const r of rows) {
    const key = r[dimension] ?? "unknown";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].map(([value, list]) => ({ value, stats: summarize(list) })).sort((a, b) => b.stats.visitors - a.stats.visitors);
}

const STEPS: Array<{ step: Step; num: keyof FunnelStats; den: keyof FunnelStats }> = [
  { step: "visit_to_product", num: "productViewers", den: "visitors" },
  { step: "product_to_cart", num: "carts", den: "productViewers" },
  { step: "cart_to_checkout", num: "checkouts", den: "carts" },
  { step: "checkout_to_order", num: "buyers", den: "checkouts" },
];

/** Two-proportion z statistic (pooled). Negative when the first proportion is lower. */
export function twoProportionZ(x1: number, n1: number, x2: number, n2: number): number {
  if (n1 === 0 || n2 === 0) return 0;
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se > 0 ? (x1 / n1 - x2 / n2) / se : 0;
}

export function findLeaks(rows: FunnelRow[], opts: { minBase?: number; minGap?: number; z?: number } = {}): Leak[] {
  const minBase = opts.minBase ?? 100;
  const minGap = opts.minGap ?? 0.2;
  const zLimit = opts.z ?? -2.58;
  const leaks: Leak[] = [];
  for (const dimension of ["device", "source", "visitorType"] as Dimension[]) {
    const groups = breakdown(rows, dimension).filter((g) => g.value !== "unknown");
    if (groups.length < 2) continue;
    for (const g of groups) {
      const others = summarize(rows.filter((r) => (r[dimension] ?? "unknown") !== g.value && (r[dimension] ?? "unknown") !== "unknown"));
      for (const { step, num, den } of STEPS) {
        const x1 = g.stats[num] as number;
        const n1 = g.stats[den] as number;
        const x2 = others[num] as number;
        const n2 = others[den] as number;
        if (n1 < minBase || n2 < minBase) continue;
        const rate = x1 / n1;
        const otherRate = x2 / n2;
        if (otherRate <= 0 || rate / otherRate - 1 > -minGap) continue;
        const z = twoProportionZ(x1, n1, x2, n2);
        if (z > zLimit) continue;
        leaks.push({ dimension, value: g.value, step, rate, otherRate, base: n1, lost: Math.round((otherRate - rate) * n1), z });
      }
    }
  }
  return leaks.sort((a, b) => b.lost - a.lost);
}

export type PlanVerdict = "small_changes" | "bold_changes" | "too_low";

interface Durations {
  /** Days to detect a 10% / 20% relative difference, never below minDays; null when it cannot be estimated. */
  d10: number | null;
  d20: number | null;
}

interface DurationSettings {
  minDays: number;
  maxDays: number;
}

function durations(perDay: number, arms: number, rate: number, settings: DurationSettings): Durations {
  const d = (mde: number) => {
    const n = daysToDetect(perDay, arms, rate, mde);
    return n === null ? null : Math.max(n, settings.minDays);
  };
  return { d10: d(0.1), d20: d(0.2) };
}

function verdictOf(all: Durations[], maxDays: number): PlanVerdict {
  const fits = (d: number | null) => d !== null && d <= maxDays;
  return all.some((x) => fits(x.d10)) ? "small_changes" : all.some((x) => fits(x.d20)) ? "bold_changes" : "too_low";
}

export interface PlanLine extends Durations {
  metric: "order" | "add_to_cart";
  /** Visitors a day who would enter a test measured on this metric. */
  perDay: number;
  rate: number;
}

export interface TestPlan {
  lines: PlanLine[];
  maxDays: number;
  verdict: PlanVerdict;
}

/** "Is there enough traffic to test?": how long a 50/50 test on every visitor of the page would take,
 * measured on orders (whole store) and on add to cart (product pages), against the shop's maximum
 * duration. A test on a segment or on part of the traffic takes longer. */
export function testPlan(total: FunnelStats, days: number, settings: DurationSettings): TestPlan {
  const line = (metric: PlanLine["metric"], visitors: number, rate: number): PlanLine => {
    const perDay = days > 0 ? visitors / days : 0;
    return { metric, perDay, rate, ...durations(perDay, 2, rate, settings) };
  };
  const lines = [line("order", total.visitors, total.rates.overall), line("add_to_cart", total.productViewers, total.rates.cart)];
  return { lines, maxDays: settings.maxDays, verdict: verdictOf(lines, settings.maxDays) };
}

/** The parts of a test that decide how many visitors enter it and how often they convert. */
export interface TestShape {
  pageType: string;
  pathFilter: string;
  device: string[];
  visitor: string[];
  source: string[];
  country: string;
  /** Share of the targeted visitors that enter the test, in percent. */
  traffic: number;
  metric: string;
  /** Original included. */
  versions: number;
}

export type TestEstimate =
  | { kind: "unknown_page" }
  | { kind: "unknown_country" }
  | { kind: "no_data" }
  | ({ kind: "estimate"; perDay: number; rate: number; maxDays: number; verdict: PlanVerdict; narrowed: boolean } & Durations);

/** How long this test would take at the pace of the last `days` days, split evenly between its versions.
 * Solen counts visits to product pages and to the whole store, by device, source and visitor type:
 * other page types and country filters cannot be estimated. A path filter makes it an upper bound. */
export function estimateTest(rows: FunnelRow[], days: number, test: TestShape, settings: DurationSettings): TestEstimate {
  if (test.pageType !== "product" && test.pageType !== "any") return { kind: "unknown_page" };
  if (test.country.trim()) return { kind: "unknown_country" };
  const keep = (rule: string[], value: string | null) => !rule.length || (value !== null && rule.includes(value));
  const t = summarize(rows.filter((r) => keep(test.device, r.device) && keep(test.visitor, r.visitorType) && keep(test.source, r.source)));
  const entering = test.pageType === "product" ? t.productViewers : t.visitors;
  const converted = test.metric === "add_to_cart" ? t.carts : test.metric === "checkout" ? t.checkouts : t.buyers;
  const perDay = days > 0 ? ((entering / days) * Math.min(100, Math.max(0, test.traffic))) / 100 : 0;
  const rate = ratio(converted, entering);
  const d = durations(perDay, Math.max(2, test.versions), rate, settings);
  if (perDay <= 0 || d.d20 === null) return { kind: "no_data" };
  return { kind: "estimate", perDay, rate, maxDays: settings.maxDays, verdict: verdictOf([d], settings.maxDays), narrowed: test.pathFilter.trim() !== "", ...d };
}
