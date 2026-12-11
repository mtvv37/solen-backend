// When is a test done, and what did it say? Rules are explicit so the merchant can read them.
// The numbers are computed here; no model "decides" anything.

import { analyze, srmPValue, type Analysis, type ArmCounts } from "./stats";

export interface DecisionSettings {
  /** Probability that the variant beats control needed to call a winner (0.95). */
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
  /** A variant is stopped early if it is very likely worse, even before the test is "ready". */
  earlyHarmMinVisitors: 200,
  earlyHarmProbability: 0.99,
  /** Once ready, a variant is stopped if it is likely worse. */
  harmProbability: 0.95,
  /** A winner must not risk more than this relative loss (0.5%). */
  maxExpectedLoss: 0.005,
} as const;

export type CollectingReason = "min_days" | "min_visitors" | "min_conversions" | "not_significant";

export type Decision =
  | { kind: "collecting"; reasons: CollectingReason[]; analysis: Analysis | null }
  | { kind: "winner"; arm: string; analysis: Analysis }
  | { kind: "harmful"; arms: string[]; analysis: Analysis }
  | { kind: "no_difference"; analysis: Analysis }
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
      const enough = v.visitors >= GUARDRAILS.earlyHarmMinVisitors && controlArm.visitors >= GUARDRAILS.earlyHarmMinVisitors;
      return enough && (probWorse >= GUARDRAILS.earlyHarmProbability || (ready && probWorse >= GUARDRAILS.harmProbability));
    })
    .map((v) => v.key);
  if (harmful.length) return { kind: "harmful", arms: harmful, analysis };

  if (!ready) return { kind: "collecting", reasons, analysis };

  const best = variants.reduce((a, b) => ((b.probBeatControl ?? 0) > (a.probBeatControl ?? 0) ? b : a));
  if ((best.probBeatControl ?? 0) >= settings.confidence && (best.expectedLossRel ?? 1) <= GUARDRAILS.maxExpectedLoss) {
    return { kind: "winner", arm: best.key, analysis };
  }
  if (days >= settings.maxDays) return { kind: "no_difference", analysis };
  return { kind: "collecting", reasons: ["not_significant"], analysis };
}

/** A rollout keeps a holdback group: revert if the shipped change turns out to hurt. */
export function rolloutHurts(on: ArmCounts, holdback: ArmCounts, minHoldbackVisitors = 300): { hurts: boolean; analysis: Analysis | null } {
  if (holdback.visitors < minHoldbackVisitors || on.visitors < minHoldbackVisitors) return { hurts: false, analysis: null };
  const analysis = analyze(
    [
      { key: "holdback", visitors: holdback.visitors, conversions: holdback.conversions },
      { key: "on", visitors: on.visitors, conversions: on.conversions },
    ],
    "holdback",
  );
  const onArm = analysis.arms.find((a) => a.key === "on")!;
  return { hurts: 1 - (onArm.probBeatControl ?? 0.5) >= GUARDRAILS.earlyHarmProbability, analysis };
}
