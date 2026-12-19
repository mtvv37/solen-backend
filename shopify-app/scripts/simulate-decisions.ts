// How much traffic does a Solen test need? Monte Carlo over the app's own decision rule.
//
// Each run simulates one A/B test (control vs b, 50/50) on a page that receives `monthly` new
// visitors, with a true conversion rate `base` for control and `base * (1 + lift)` for b. Every
// `checkHours` the counts go through decide() from app/lib/decision.ts with the shop defaults from
// prisma/schema.prisma (95%, 400 visitors and 20 conversions per arm, 7 to 28 days), exactly as
// the hourly evaluation does. The run stops at the first decision, or after `horizon` days.
//
// Simplifications (stated in docs/TRAFFIC_THRESHOLD.md): constant daily traffic, conversions in
// the same hour as the visit, visitors independent, no novelty effect, no seasonality.
//
// Usage: npx vite-node scripts/run-simulation.ts -- --rule v2 --runs 400 --shard 0/4 --out grid.json
//        npx vite-node scripts/run-simulation.ts -- --rule v1 --cells comparison --horizon 28 --runs 200 --out v1.json
// --rule v1 is the rule used until 18/12/2026 (posterior only), v2 the current one (app/lib/decision.ts).
// Checks every hour by default (--check-hours), like the server.

import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { decide, GUARDRAILS, winnerLambda, type CollectingReason, type Decision, type DecisionInput, type DecisionSettings } from "../app/lib/decision";
import { analyze, evidence, mulberry32, srmPValue, type ArmCounts } from "../app/lib/stats";

export const SHOP_DEFAULTS: DecisionSettings = { confidence: 0.95, minVisitors: 400, minConversions: 20, minDays: 7, maxDays: 28 };

// The rule used until 18/12/2026, kept to compare: posterior probability thresholds only.
const V1_GUARDRAILS = { srmMinVisitors: 200, srmPValue: 0.001, earlyHarmMinVisitors: 200, earlyHarmProbability: 0.99, harmProbability: 0.95, maxExpectedLoss: 0.005 } as const;

export function decideV1(input: DecisionInput): Decision {
  const { arms, weights, control, days, settings } = input;
  const total = arms.reduce((s, a) => s + a.visitors, 0);
  if (arms.length > 1 && total >= V1_GUARDRAILS.srmMinVisitors) {
    const p = srmPValue(
      arms.map((a) => a.visitors),
      arms.map((a) => weights[a.key] ?? 0),
    );
    if (p < V1_GUARDRAILS.srmPValue) return { kind: "srm", pValue: p };
  }
  if (arms.length < 2 || total === 0) return { kind: "collecting", reasons: ["min_visitors"], analysis: null };

  const analysis = analyze(arms, control);
  const controlArm = analysis.arms.find((a) => a.key === control)!;
  const variants = analysis.arms.filter((a) => a.key !== control);

  const reasons: CollectingReason[] = [];
  if (days < settings.minDays) reasons.push("min_days");
  if (arms.some((a) => a.visitors < settings.minVisitors)) reasons.push("min_visitors");
  const conversions = arms.reduce((s, a) => s + a.conversions, 0);
  if (conversions < settings.minConversions * arms.length) reasons.push("min_conversions");
  const ready = reasons.length === 0;

  // Guardrail first: protecting revenue beats finding a winner.
  const harmful = variants
    .filter((v) => {
      const probWorse = 1 - (v.probBeatControl ?? 0.5);
      const enough = v.visitors >= V1_GUARDRAILS.earlyHarmMinVisitors && controlArm.visitors >= V1_GUARDRAILS.earlyHarmMinVisitors;
      return enough && (probWorse >= V1_GUARDRAILS.earlyHarmProbability || (ready && probWorse >= V1_GUARDRAILS.harmProbability));
    })
    .map((v) => v.key);
  if (harmful.length) return { kind: "harmful", arms: harmful, analysis };

  if (!ready) return { kind: "collecting", reasons, analysis };

  const best = variants.reduce((a, b) => ((b.probBeatControl ?? 0) > (a.probBeatControl ?? 0) ? b : a));
  if ((best.probBeatControl ?? 0) >= settings.confidence && (best.expectedLossRel ?? 1) <= V1_GUARDRAILS.maxExpectedLoss) {
    return { kind: "winner", arm: best.key, analysis };
  }
  if (days >= settings.maxDays) return { kind: "no_difference", analysis };
  return { kind: "collecting", reasons: ["not_significant"], analysis };
}

export type Rule = "v1" | "v2";
const RULES: Record<Rule, (input: DecisionInput) => Decision> = { v1: decideV1, v2: decide };

// Shortcuts, so that an hourly simulation runs in minutes. Each one only skips checks whose answer
// is certain to be "collecting"; the real decide() runs whenever a decision is possible.
// v2: exact. Harm, winner, SRM and the end of the test each need a condition computed here first.
function ready(arms: ArmCounts[], days: number, settings: DecisionSettings): boolean {
  return (
    days >= settings.minDays &&
    arms.every((a) => a.visitors >= settings.minVisitors) &&
    arms.reduce((s, a) => s + a.conversions, 0) >= settings.minConversions * arms.length
  );
}

function mayDecideV2(arms: ArmCounts[], days: number, settings: DecisionSettings): boolean {
  const [c, b] = arms;
  // Past maxDays every test ends: no_difference when ready, not_enough_traffic otherwise.
  if (days >= settings.maxDays) return true;
  if (c.visitors + b.visitors >= GUARDRAILS.srmMinVisitors && srmPValue([c.visitors, b.visitors], [50, 50]) < GUARDRAILS.srmPValue) return true;
  // Harm needs both arms at harmMinVisitors, a winner both at minVisitors (higher).
  if (Math.min(c.visitors, b.visitors) < Math.min(GUARDRAILS.harmMinVisitors, settings.minVisitors)) return false;
  const e = evidence(c, b);
  return (e.logOddsRatio < 0 && e.lambda >= 1 / GUARDRAILS.harmAlpha) || (e.logOddsRatio > 0 && e.lambda >= winnerLambda(settings.confidence, 1));
}

// v1: a normal approximation of P(b beats control) with a wide margin (0.85 against thresholds of
// 0.95 and 0.99), and the real check whenever conversions are too few for the approximation.
function mayDecideV1(arms: ArmCounts[], days: number, settings: DecisionSettings): boolean {
  const [c, b] = arms;
  if (days >= settings.maxDays && ready(arms, days, settings)) return true;
  if (c.visitors + b.visitors >= V1_GUARDRAILS.srmMinVisitors && srmPValue([c.visitors, b.visitors], [50, 50]) < V1_GUARDRAILS.srmPValue) return true;
  if (c.visitors < V1_GUARDRAILS.earlyHarmMinVisitors || b.visitors < V1_GUARDRAILS.earlyHarmMinVisitors) return false;
  if (c.conversions < 10 || b.conversions < 10) return true;
  const m = (x: ArmCounts) => (x.conversions + 1) / (x.visitors + 2);
  const v = (x: ArmCounts) => (m(x) * (1 - m(x))) / (x.visitors + 3);
  const z = (m(b) - m(c)) / Math.sqrt(v(b) + v(c));
  const pBeat = 0.5 * (1 + erf(z / Math.SQRT2));
  return pBeat >= 0.85 || 1 - pBeat >= 0.85;
}

function erf(x: number): number {
  // Abramowitz and Stegun 7.1.26, absolute error below 1.5e-7.
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

const SHORTCUTS: Record<Rule, (arms: ArmCounts[], days: number, settings: DecisionSettings) => boolean> = { v1: mayDecideV1, v2: mayDecideV2 };

export interface Cell {
  monthly: number;
  base: number;
  lift: number;
}

export type Outcome = "winner" | "harmful" | "no_difference" | "not_enough_traffic" | "srm" | "still_collecting";

export interface RunResult {
  outcome: Outcome;
  day: number | null;
}

function binomial(n: number, p: number, rng: () => number): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (rng() < p) k++;
  return k;
}

/** One simulated test. Visitors arrive evenly over the day; decisions are checked every `checkHours`. */
export function simulateRun(
  cell: Cell,
  rng: () => number,
  opts: { checkHours: number; horizonDays: number; settings?: DecisionSettings; rule?: Rule; exact?: boolean },
): RunResult {
  const settings = opts.settings ?? SHOP_DEFAULTS;
  const decideWith = RULES[opts.rule ?? "v2"];
  const mayDecide = SHORTCUTS[opts.rule ?? "v2"];
  const perCheck = (cell.monthly / 30) * (opts.checkHours / 24);
  const rateB = Math.min(0.999, cell.base * (1 + cell.lift));
  const arms = [
    { key: "control", visitors: 0, conversions: 0 },
    { key: "b", visitors: 0, conversions: 0 },
  ];
  let carry = 0;
  const checks = Math.round((opts.horizonDays * 24) / opts.checkHours);
  for (let c = 1; c <= checks; c++) {
    carry += perCheck;
    const arriving = Math.floor(carry);
    carry -= arriving;
    const toB = binomial(arriving, 0.5, rng);
    arms[0].visitors += arriving - toB;
    arms[1].visitors += toB;
    arms[0].conversions += binomial(arriving - toB, cell.base, rng);
    arms[1].conversions += binomial(toB, rateB, rng);
    const days = (c * opts.checkHours) / 24;
    if (!opts.exact && !mayDecide(arms, days, settings)) continue;
    const decision = decideWith({ arms, weights: { control: 50, b: 50 }, control: "control", days, settings });
    if (decision.kind === "winner") return { outcome: "winner", day: days };
    if (decision.kind === "harmful") return { outcome: "harmful", day: days };
    if (decision.kind === "srm") return { outcome: "srm", day: days };
    if (decision.kind === "no_difference") return { outcome: "no_difference", day: days };
    if (decision.kind === "not_enough_traffic") return { outcome: "not_enough_traffic", day: days };
  }
  return { outcome: "still_collecting", day: null };
}

export interface CellSummary extends Cell {
  runs: number;
  /** Share of runs ending in each outcome within 28 days, and within the horizon. */
  by28: Record<Outcome, number>;
  byHorizon: Record<Outcome, number>;
  medianDecisionDay: number | null;
  medianWinnerDay: number | null;
}

const OUTCOMES: Outcome[] = ["winner", "harmful", "no_difference", "not_enough_traffic", "srm", "still_collecting"];

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function summarize(cell: Cell, results: RunResult[]): CellSummary {
  const share = (pred: (r: RunResult) => boolean) => results.filter(pred).length / results.length;
  const by28 = Object.fromEntries(
    OUTCOMES.map((o) => [o, o === "still_collecting" ? share((r) => r.day === null || r.day > 28) : share((r) => r.outcome === o && r.day !== null && r.day <= 28)]),
  ) as Record<Outcome, number>;
  const byHorizon = Object.fromEntries(OUTCOMES.map((o) => [o, share((r) => r.outcome === o)])) as Record<Outcome, number>;
  return {
    ...cell,
    runs: results.length,
    by28,
    byHorizon,
    medianDecisionDay: median(results.filter((r) => r.day !== null).map((r) => r.day!)),
    medianWinnerDay: median(results.filter((r) => r.outcome === "winner").map((r) => r.day!)),
  };
}

export const GRID = {
  monthly: [1_000, 3_000, 10_000, 30_000, 100_000],
  base: [0.01, 0.02, 0.03, 0.07],
  lift: [-0.1, 0, 0.05, 0.1, 0.2],
};

/** Before / after comparison of the two rules: fewer cells, since the previous rule is slow to simulate. */
export const COMPARISON = { monthly: [10_000, 30_000, 100_000], base: 0.03, lift: [0, 0.1, -0.1] };

export function main(argv: string[]) {
  const { values } = parseArgs({
    args: argv.filter((a) => a !== "--"),
    options: {
      rule: { type: "string", default: "v2" },
      cells: { type: "string", default: "grid" },
      runs: { type: "string", default: "400" },
      "check-hours": { type: "string", default: "1" },
      horizon: { type: "string", default: "90" },
      shard: { type: "string", default: "0/1" },
      /** Only cells [from, to) of the list, to split a slow run by hand. */
      from: { type: "string", default: "0" },
      to: { type: "string" },
      out: { type: "string" },
    },
  });
  const rule = values.rule as Rule;
  if (!(rule in RULES)) throw new Error(`--rule must be v1 or v2`);
  const runs = Number(values.runs);
  const checkHours = Number(values["check-hours"]);
  const horizonDays = Number(values.horizon);
  const [shard, shards] = values.shard!.split("/").map(Number);
  const cells: Cell[] =
    values.cells === "comparison"
      ? COMPARISON.monthly.flatMap((monthly) => COMPARISON.lift.map((lift) => ({ monthly, base: COMPARISON.base, lift })))
      : GRID.monthly.flatMap((monthly) => GRID.base.flatMap((base) => GRID.lift.map((lift) => ({ monthly, base, lift }))));
  const to = values.to === undefined ? cells.length : Number(values.to);
  const mine = cells.filter((_, i) => i % shards === shard && i >= Number(values.from) && i < to);
  const out: CellSummary[] = [];
  for (const cell of mine) {
    const seed = Math.round(cell.monthly * 7 + cell.base * 1e5 + (cell.lift + 1) * 1e3);
    const rng = mulberry32(seed);
    const results = Array.from({ length: runs }, () => simulateRun(cell, rng, { checkHours, horizonDays, rule }));
    const summary = summarize(cell, results);
    out.push(summary);
    console.info(JSON.stringify({ rule, ...cell, winner28: summary.by28.winner, harmful28: summary.by28.harmful, collecting28: summary.by28.still_collecting }));
    // Written after every cell, so an interrupted run keeps what it finished.
    if (values.out) writeFileSync(values.out, JSON.stringify({ rule, checkHours, horizonDays, runs, settings: SHOP_DEFAULTS, cells: out }, null, 1));
  }
}
