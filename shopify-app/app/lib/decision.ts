// When is a test done, and what did it say? Rules are explicit so the merchant can read them.
// The numbers are computed here; no model "decides" anything.
//
// The evaluation runs every hour, so every rule below is checked hundreds of times per test.
// A posterior probability alone ("95% chance to beat control") crosses its threshold by chance
// when checked that often: in simulation, 37% to 45% of changes that do nothing were called a
// winner or stopped as harmful within 28 days (docs/TRAFFIC_THRESHOLD.md). Winner and harm calls therefore also
// need always-valid evidence (mSPRT, see stats.ts), whose false alarm rate holds however often
// it is checked. The posterior stays what the merchant reads.

import { analyze, daysToDetect, evidence, srmPValue, type Analysis, type ArmCounts } from "./stats";

export interface DecisionSettings {
  /** Probability that the variant beats control needed to call a winner (0.95). Also sets the
   * level of the always-valid test: 1 - confidence false winners at most, per variant. */
  confidence: number;
  minVisitors: number;
  minConversions: number;
  minDays: number;
  maxDays: number;
}

export const GUARDRAILS = {
  /** Below this, the sample ratio check is too noisy to act on. */
  srmMinVisitors: 200,
  srmPValue: 0.001,
  /** A variant can be stopped as harmful from this many visitors per arm, before the test is "ready". */
  harmMinVisitors: 200,
  /** Two-sided level of the always-valid harm test: at most about 5% of changes that do nothing are
   * stopped as harmful over a whole test, however often it is checked. */
  harmAlpha: 0.1,
  /** A winner must not risk more than this relative loss (0.5%). */
  maxExpectedLoss: 0.005,
} as const;

/** Evidence threshold to call a winner: two-sided level 2 * (1 - confidence), split across variants. */
export function winnerLambda(confidence: number, variants: number): number {
  const alpha = (2 * (1 - confidence)) / Math.max(1, variants);
  return 1 / Math.max(alpha, 1e-6);
}

export type CollectingReason = "min_days" | "min_visitors" | "min_conversions" | "not_significant";

export type Decision =
  | { kind: "collecting"; reasons: CollectingReason[]; analysis: Analysis | null }
  | { kind: "winner"; arm: string; analysis: Analysis }
  | { kind: "harmful"; arms: string[]; analysis: Analysis }
  | { kind: "no_difference"; analysis: Analysis }
  /** Past maxDays without reaching the minimum visitors or conversions: the test cannot conclude
   * at this traffic, so it ends instead of holding the page for months. */
  | { kind: "not_enough_traffic"; reasons: CollectingReason[]; analysis: Analysis | null }
  | { kind: "srm"; pValue: number };

export interface DecisionInput {
  arms: ArmCounts[];
  weights: Record<string, number>;
  control: string;
  days: number;
  settings: DecisionSettings;
}

export function decide(input: DecisionInput): Decision {
  const { arms, weights, control, days, settings } = input;
  const total = arms.reduce((s, a) => s + a.visitors, 0);
  if (arms.length > 1 && total >= GUARDRAILS.srmMinVisitors) {
    const p = srmPValue(
      arms.map((a) => a.visitors),
      arms.map((a) => weights[a.key] ?? 0),
    );
    if (p < GUARDRAILS.srmPValue) return { kind: "srm", pValue: p };
  }
  if (arms.length < 2 || total === 0) {
    return days >= settings.maxDays ? { kind: "not_enough_traffic", reasons: ["min_visitors"], analysis: null } : { kind: "collecting", reasons: ["min_visitors"], analysis: null };
  }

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
  const controlCounts = arms.find((a) => a.key === control)!;
  const shown = (v: { key: string }) => evidence(controlCounts, arms.find((a) => a.key === v.key)!);
  const harmful = variants
    .filter((v) => {
      if (v.visitors < GUARDRAILS.harmMinVisitors || controlArm.visitors < GUARDRAILS.harmMinVisitors) return false;
      const e = shown(v);
      return e.logOddsRatio < 0 && e.lambda >= 1 / GUARDRAILS.harmAlpha;
    })
    .map((v) => v.key);
  if (harmful.length) return { kind: "harmful", arms: harmful, analysis };

  if (!ready) {
    // min_days cannot be among the reasons at maxDays: settings keep maxDays >= minDays.
    return days >= settings.maxDays ? { kind: "not_enough_traffic", reasons, analysis } : { kind: "collecting", reasons, analysis };
  }

  const threshold = winnerLambda(settings.confidence, variants.length);
  const best = variants.reduce((a, b) => ((b.probBeatControl ?? 0) > (a.probBeatControl ?? 0) ? b : a));
  const e = shown(best);
  if (
    (best.probBeatControl ?? 0) >= settings.confidence &&
    (best.expectedLossRel ?? 1) <= GUARDRAILS.maxExpectedLoss &&
    e.logOddsRatio > 0 &&
    e.lambda >= threshold
  ) {
    return { kind: "winner", arm: best.key, analysis };
  }
  if (days >= settings.maxDays) return { kind: "no_difference", analysis };
  return { kind: "collecting", reasons: ["not_significant"], analysis };
}

/** A rollout keeps a holdback group: revert if the shipped change turns out to hurt. Checked every
 * hour for as long as the rollout lives, so it uses the always-valid harm test too. */
export function rolloutHurts(on: ArmCounts, holdback: ArmCounts, minHoldbackVisitors = 300): { hurts: boolean; analysis: Analysis | null } {
  if (holdback.visitors < minHoldbackVisitors || on.visitors < minHoldbackVisitors) return { hurts: false, analysis: null };
  const analysis = analyze(
    [
      { key: "holdback", visitors: holdback.visitors, conversions: holdback.conversions },
      { key: "on", visitors: on.visitors, conversions: on.conversions },
    ],
    "holdback",
  );
  const e = evidence(holdback, on);
  return { hurts: e.logOddsRatio < 0 && e.lambda >= 1 / GUARDRAILS.harmAlpha, analysis };
}

/** Where a running test is heading at its current pace, so the merchant learns early that it cannot
 * conclude instead of waiting until maxDays. */
export type Projection =
  | { kind: "too_early" }
  | { kind: "short_of_minimums"; maxDays: number }
  | { kind: "on_track"; remaining: number }
  | { kind: "bold_only"; remaining: number | null; maxDays: number }
  | { kind: "unlikely"; maxDays: number };

export function projectTest(arms: ArmCounts[], control: string, days: number, settings: DecisionSettings): Projection {
  const controlArm = arms.find((a) => a.key === control);
  // Less than a day of traffic says little about the pace.
  if (days < 1 || arms.length < 2 || !controlArm || controlArm.visitors === 0) return { kind: "too_early" };
  const atEnd = settings.maxDays / days;
  const conversions = arms.reduce((s, a) => s + a.conversions, 0);
  if (arms.some((a) => a.visitors * atEnd < settings.minVisitors) || conversions * atEnd < settings.minConversions * arms.length) {
    return { kind: "short_of_minimums", maxDays: settings.maxDays };
  }
  const perDay = arms.reduce((s, a) => s + a.visitors, 0) / days;
  const base = controlArm.conversions / controlArm.visitors;
  const finish = (mde: number) => {
    const need = daysToDetect(perDay, arms.length, base, mde);
    return need === null ? null : Math.max(need, settings.minDays);
  };
  const d10 = finish(0.1);
  const d20 = finish(0.2);
  const left = (d: number | null) => (d === null ? null : Math.max(0, Math.ceil(d - days)));
  if (d10 !== null && d10 <= settings.maxDays) return { kind: "on_track", remaining: left(d10)! };
  if (d20 !== null && d20 <= settings.maxDays) return { kind: "bold_only", remaining: left(d10), maxDays: settings.maxDays };
  return { kind: "unlikely", maxDays: settings.maxDays };
}
