import { describe, expect, it } from "vitest";
import { analyze, chiSquarePValue, daysToDetect, evidence, gammaP, mulberry32, sampleBeta, sampleSizePerArm, sequentialSampleSizePerArm, srmPValue } from "../app/lib/stats";
import { decide, projectTest, rolloutHurts, winnerLambda, type DecisionSettings } from "../app/lib/decision";

const settings: DecisionSettings = { confidence: 0.95, minVisitors: 400, minConversions: 20, minDays: 7, maxDays: 28 };

describe("sampling", () => {
  it("draws Beta samples with the right mean", () => {
    const rng = mulberry32(1);
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += sampleBeta(31, 971, rng);
    expect(sum / 20000).toBeCloseTo(31 / 1002, 3);
  });
});

describe("chi-square", () => {
  it("matches reference values", () => {
    expect(chiSquarePValue(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquarePValue(6.635, 1)).toBeCloseTo(0.01, 3);
    expect(chiSquarePValue(5.991, 2)).toBeCloseTo(0.05, 3);
    expect(chiSquarePValue(43.82, 19)).toBeCloseTo(0.001, 3);
    expect(gammaP(1, 0)).toBe(0);
  });

  it("flags a broken split, not a normal one", () => {
    expect(srmPValue([5000, 5050], [50, 50])).toBeGreaterThan(0.5);
    expect(srmPValue([5000, 5400], [50, 50])).toBeLessThan(0.001);
    expect(srmPValue([3300, 6700], [1, 2])).toBeGreaterThan(0.3);
    expect(srmPValue([0, 0], [1, 1])).toBe(1);
  });
});

describe("analyze", () => {
  it("finds a real 20% uplift and is unsure about noise", () => {
    const clear = analyze(
      [
        { key: "control", visitors: 10000, conversions: 300 },
        { key: "b", visitors: 10000, conversions: 360 },
      ],
      "control",
    );
    const b = clear.arms.find((a) => a.key === "b")!;
    expect(b.probBeatControl!).toBeGreaterThan(0.98);
    expect(b.upliftMean!).toBeGreaterThan(0.15);
    expect(b.upliftLow!).toBeGreaterThan(0);
    expect(b.upliftHigh!).toBeGreaterThan(b.upliftMean!);
    expect(b.expectedLossRel!).toBeLessThan(0.001);

    const noise = analyze(
      [
        { key: "control", visitors: 1000, conversions: 30 },
        { key: "b", visitors: 1000, conversions: 31 },
      ],
      "control",
    );
    const nb = noise.arms.find((a) => a.key === "b")!;
    expect(nb.probBeatControl!).toBeGreaterThan(0.3);
    expect(nb.probBeatControl!).toBeLessThan(0.75);
  });

  it("is deterministic for the same input", () => {
    const arms = [
      { key: "control", visitors: 500, conversions: 20 },
      { key: "b", visitors: 500, conversions: 25 },
      { key: "c", visitors: 500, conversions: 18 },
    ];
    expect(analyze(arms, "control")).toEqual(analyze(arms, "control"));
    const probBest = analyze(arms, "control").arms.reduce((s, a) => s + a.probBest, 0);
    expect(probBest).toBeCloseTo(1, 6);
  });
});

describe("planning", () => {
  it("gives the classic sample sizes", () => {
    // 3% base rate, +10% relative change: about 53k visitors per arm.
    const n = sampleSizePerArm(0.03, 0.1)!;
    expect(n).toBeGreaterThan(50000);
    expect(n).toBeLessThan(56000);
    expect(sampleSizePerArm(0, 0.1)).toBeNull();
  });

  it("plans for the always-valid rule, which needs more visitors than a single look", () => {
    const fixed = sampleSizePerArm(0.03, 0.1)!;
    const seq = sequentialSampleSizePerArm(0.03, 0.1)!;
    // Hourly checks cost roughly 1.5 to 2 times the sample of a test read once.
    expect(seq / fixed).toBeGreaterThan(1.5);
    expect(seq / fixed).toBeLessThan(2.2);
    expect(sequentialSampleSizePerArm(0.03, 0.1, 20)!).toBeGreaterThan(seq);
    expect(daysToDetect(1000, 2, 0.03, 0.1)).toBe(Math.ceil((seq * 2) / 1000));
    expect(daysToDetect(0, 2, 0.03, 0.1)).toBeNull();
    expect(sequentialSampleSizePerArm(0, 0.1)).toBeNull();
  });

  it("matches the simulated rule: a +10% change at 7% on 100k visitors a month lands within 28 days", () => {
    // scripts/simulate-decisions.ts: about 92% of such tests find the winner within 28 days.
    expect(daysToDetect(100_000 / 30, 2, 0.07, 0.1)!).toBeLessThanOrEqual(28);
  });
});

describe("decide", () => {
  const weights = { control: 50, b: 50 };

  it("keeps collecting before the minimum duration and sample", () => {
    const d = decide({ arms: [{ key: "control", visitors: 300, conversions: 9 }, { key: "b", visitors: 310, conversions: 15 }], weights, control: "control", days: 3, settings });
    expect(d.kind).toBe("collecting");
    if (d.kind === "collecting") expect(d.reasons).toEqual(expect.arrayContaining(["min_days", "min_visitors"]));
  });

  it("calls a winner only when ready, confident and low-risk", () => {
    const d = decide({ arms: [{ key: "control", visitors: 6000, conversions: 180 }, { key: "b", visitors: 6000, conversions: 240 }], weights, control: "control", days: 10, settings });
    expect(d).toMatchObject({ kind: "winner", arm: "b" });
  });

  it("stops a clearly harmful variant early, whatever the duration", () => {
    const d = decide({ arms: [{ key: "control", visitors: 1500, conversions: 75 }, { key: "b", visitors: 1500, conversions: 30 }], weights, control: "control", days: 2, settings });
    expect(d).toMatchObject({ kind: "harmful", arms: ["b"] });
  });

  it("ends with no difference at the maximum duration", () => {
    const d = decide({ arms: [{ key: "control", visitors: 5000, conversions: 150 }, { key: "b", visitors: 5000, conversions: 152 }], weights, control: "control", days: 28, settings });
    expect(d.kind).toBe("no_difference");
  });

  it("ends for lack of traffic at the maximum duration, not before", () => {
    const thin = [{ key: "control", visitors: 350, conversions: 4 }, { key: "b", visitors: 340, conversions: 6 }];
    const early = decide({ arms: thin, weights, control: "control", days: 27.9, settings });
    expect(early.kind).toBe("collecting");
    const late = decide({ arms: thin, weights, control: "control", days: 28, settings });
    expect(late.kind).toBe("not_enough_traffic");
    if (late.kind === "not_enough_traffic") expect(late.reasons).toEqual(["min_visitors", "min_conversions"]);
    const empty = decide({ arms: [{ key: "control", visitors: 0, conversions: 0 }, { key: "b", visitors: 0, conversions: 0 }], weights, control: "control", days: 30, settings });
    expect(empty).toMatchObject({ kind: "not_enough_traffic", reasons: ["min_visitors"], analysis: null });
  });

  it("still stops a harmful variant at the maximum duration, even below the minimums", () => {
    const d = decide({ arms: [{ key: "control", visitors: 390, conversions: 80 }, { key: "b", visitors: 390, conversions: 20 }], weights, control: "control", days: 28, settings });
    expect(d).toMatchObject({ kind: "harmful", arms: ["b"] });
  });

  it("refuses to conclude on a broken split", () => {
    const d = decide({ arms: [{ key: "control", visitors: 4000, conversions: 120 }, { key: "b", visitors: 5000, conversions: 200 }], weights, control: "control", days: 10, settings });
    expect(d.kind).toBe("srm");
  });

  it("reverts a rollout that hurts against its holdback, not one that does not", () => {
    expect(rolloutHurts({ key: "on", visitors: 9500, conversions: 190 }, { key: "holdback", visitors: 500, conversions: 25 }).hurts).toBe(true);
    expect(rolloutHurts({ key: "on", visitors: 9500, conversions: 300 }, { key: "holdback", visitors: 500, conversions: 15 }).hurts).toBe(false);
    expect(rolloutHurts({ key: "on", visitors: 9500, conversions: 100 }, { key: "holdback", visitors: 100, conversions: 10 }).hurts).toBe(false);
  });
});

describe("always-valid evidence (mSPRT)", () => {
  it("is neutral without data and symmetric in the direction of the effect", () => {
    const none = evidence({ key: "control", visitors: 0, conversions: 0 }, { key: "b", visitors: 0, conversions: 0 });
    expect(none.logOddsRatio).toBeCloseTo(0, 12);
    expect(none.lambda).toBeLessThanOrEqual(1);
    const up = evidence({ key: "control", visitors: 4000, conversions: 120 }, { key: "b", visitors: 4000, conversions: 160 });
    const down = evidence({ key: "control", visitors: 4000, conversions: 160 }, { key: "b", visitors: 4000, conversions: 120 });
    expect(up.logOddsRatio).toBeGreaterThan(0);
    expect(down.logOddsRatio).toBeCloseTo(-up.logOddsRatio, 12);
    expect(down.lambda).toBeCloseTo(up.lambda, 9);
  });

  it("keeps false alarms under alpha when checked every hour for 28 days", () => {
    const rng = mulberry32(7);
    const runs = 300;
    let alarms = 0;
    for (let r = 0; r < runs; r++) {
      const c = { key: "control", visitors: 0, conversions: 0 };
      const b = { key: "b", visitors: 0, conversions: 0 };
      for (let h = 0; h < 28 * 24; h++) {
        for (let i = 0; i < 40; i++) {
          const arm = rng() < 0.5 ? c : b;
          arm.visitors++;
          if (rng() < 0.03) arm.conversions++;
        }
        if (c.visitors >= 200 && evidence(c, b).lambda >= 10) {
          alarms++;
          break;
        }
      }
    }
    expect(alarms / runs).toBeLessThan(0.1);
  });

  it("asks for more variants to clear a higher bar", () => {
    expect(winnerLambda(0.95, 1)).toBeCloseTo(10, 9);
    expect(winnerLambda(0.95, 2)).toBeCloseTo(20, 9);
  });
});

describe("decide under continuous monitoring", () => {
  it("does not call a winner on a 95% posterior alone, without the evidence", () => {
    const arms = [
      { key: "control", visitors: 3000, conversions: 90 },
      { key: "b", visitors: 3000, conversions: 114 },
    ];
    const b = analyze(arms, "control").arms.find((a) => a.key === "b")!;
    expect(b.probBeatControl).toBeGreaterThanOrEqual(0.95);
    const d = decide({ arms, weights: { control: 50, b: 50 }, control: "control", days: 10, settings });
    expect(d).toMatchObject({ kind: "collecting", reasons: ["not_significant"] });
  });
});

describe("projection of a running test", () => {
  const arms = (n: number, cControl: number, cVariant: number) => [{ key: "control", visitors: n, conversions: cControl }, { key: "b", visitors: n, conversions: cVariant }];

  it("waits for a full day of traffic", () => {
    expect(projectTest(arms(500, 30, 30), "control", 0.5, settings)).toEqual({ kind: "too_early" });
    expect(projectTest([], "control", 3, settings)).toEqual({ kind: "too_early" });
  });

  it("warns early when the minimums cannot be reached by the maximum duration", () => {
    expect(projectTest(arms(50, 1, 1), "control", 5, settings)).toEqual({ kind: "short_of_minimums", maxDays: 28 });
    // Enough visitors, too few conversions: 2 in 5 days, about 11 by day 28, 40 needed (20 per version).
    expect(projectTest(arms(2000, 1, 1), "control", 5, settings)).toEqual({ kind: "short_of_minimums", maxDays: 28 });
  });

  it("says which differences can show up before the test ends", () => {
    const fast = projectTest(arms(15_000, 1050, 1060), "control", 3, settings);
    expect(fast.kind).toBe("on_track");
    if (fast.kind === "on_track") expect(fast.remaining).toBeGreaterThan(0);
    expect(projectTest(arms(3000, 210, 220), "control", 3, settings).kind).toBe("bold_only");
    expect(projectTest(arms(1000, 15, 15), "control", 5, settings)).toEqual({ kind: "unlikely", maxDays: 28 });
  });
});
