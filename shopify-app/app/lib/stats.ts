// Statistics for conversion experiments. Pure, deterministic (seeded), no dependencies.
// Bayesian beta-binomial with a uniform prior: easy to explain ("probability that B beats A")
// and robust to peeking, which merchants always do.

export interface ArmCounts {
  key: string;
  visitors: number;
  conversions: number;
}

export interface ArmResult extends ArmCounts {
  rate: number;
  /** P(this arm's true rate > control's). Undefined for control. */
  probBeatControl?: number;
  /** Expected relative loss if we ship this arm instead of control, e.g. 0.004 = 0.4%. */
  expectedLossRel?: number;
  /** Relative uplift vs control: mean and 95% credible interval. */
  upliftMean?: number;
  upliftLow?: number;
  upliftHigh?: number;
  /** P(this arm is the best of all arms). */
  probBest: number;
}

export interface Analysis {
  control: string;
  arms: ArmResult[];
  draws: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function standardNormal(rng: () => number): number {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Marsaglia–Tsang gamma sampler. */
export function sampleGamma(shape: number, rng: () => number): number {
  if (shape < 1) {
    const u = rng() || Number.MIN_VALUE;
    return sampleGamma(shape + 1, rng) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = standardNormal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function sampleBeta(a: number, b: number, rng: () => number): number {
  const x = sampleGamma(a, rng);
  const y = sampleGamma(b, rng);
  return x / (x + y);
}

function quantile(sorted: Float64Array, q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Posterior comparison of every arm against control, by Monte Carlo. */
export function analyze(arms: ArmCounts[], controlKey: string, draws = 20000, seed = 20261211): Analysis {
  const control = arms.find((a) => a.key === controlKey);
  if (!control) throw new Error(`control arm "${controlKey}" missing`);
  const rng = mulberry32(seed);
  const k = arms.length;
  const ci = arms.indexOf(control);
  const params = arms.map((a) => {
    const n = Math.max(0, Math.floor(a.visitors));
    const x = Math.min(n, Math.max(0, Math.floor(a.conversions)));
    return [1 + x, 1 + n - x] as const;
  });
  const beat = new Float64Array(k);
  const loss = new Float64Array(k);
  const best = new Float64Array(k);
  const uplift = arms.map(() => new Float64Array(draws));
  let controlMean = 0;
  const p = new Float64Array(k);
  for (let d = 0; d < draws; d++) {
    let bi = 0;
    for (let i = 0; i < k; i++) {
      p[i] = sampleBeta(params[i][0], params[i][1], rng);
      if (p[i] > p[bi]) bi = i;
    }
    best[bi]++;
    const pc = p[ci];
    controlMean += pc;
    for (let i = 0; i < k; i++) {
      if (i === ci) continue;
      if (p[i] > pc) beat[i]++;
      loss[i] += Math.max(pc - p[i], 0);
      uplift[i][d] = pc > 0 ? p[i] / pc - 1 : 0;
    }
  }
  controlMean /= draws;
  const results: ArmResult[] = arms.map((a, i) => {
    const rate = a.visitors > 0 ? a.conversions / a.visitors : 0;
    const base: ArmResult = { key: a.key, visitors: a.visitors, conversions: a.conversions, rate, probBest: best[i] / draws };
    if (i === ci) return base;
    const sorted = uplift[i].slice().sort();
    return {
      ...base,
      probBeatControl: beat[i] / draws,
      expectedLossRel: controlMean > 0 ? loss[i] / draws / controlMean : 0,
      upliftMean: sorted.reduce((s, v) => s + v, 0) / draws,
      upliftLow: quantile(sorted, 0.025),
      upliftHigh: quantile(sorted, 0.975),
    };
  });
  return { control: controlKey, arms: results, draws };
}

// ---------------------------------------------------------------------------
// Sample ratio mismatch: are visitors split the way we asked? If not, the data is broken
// (a cache, a bot, a theme script) and no conclusion should be drawn.

function logGamma(x: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized lower incomplete gamma P(s, x). */
export function gammaP(s: number, x: number): number {
  if (x <= 0) return 0;
  if (x < s + 1) {
    let sum = 1 / s;
    let term = sum;
    for (let n = 1; n < 500; n++) {
      term *= x / (s + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-14) break;
    }
    return Math.min(1, sum * Math.exp(-x + s * Math.log(x) - logGamma(s)));
  }
  // Continued fraction for Q, then P = 1 - Q.
  let b = x + 1 - s;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - s);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return Math.max(0, 1 - Math.exp(-x + s * Math.log(x) - logGamma(s)) * h);
}

export function chiSquarePValue(stat: number, df: number): number {
  if (df <= 0) return 1;
  return 1 - gammaP(df / 2, stat / 2);
}

/** p-value of a chi-square goodness-of-fit test of observed visitors against the planned weights. */
export function srmPValue(observed: number[], weights: number[]): number {
  const total = observed.reduce((s, v) => s + v, 0);
  const wsum = weights.reduce((s, v) => s + v, 0);
  if (total === 0 || wsum === 0 || observed.length < 2) return 1;
  let stat = 0;
  for (let i = 0; i < observed.length; i++) {
    const expected = (total * weights[i]) / wsum;
    if (expected > 0) stat += (observed[i] - expected) ** 2 / expected;
  }
  return chiSquarePValue(stat, observed.length - 1);
}

// ---------------------------------------------------------------------------
// Planning: how many visitors to see a given relative change, and how long that takes.

const Z_975 = 1.959963984540054;
const Z_80 = 0.8416212335729143;

/** Visitors per arm to detect a relative change `mde` (0.1 = ±10%) at 95% / 80% power. */
export function sampleSizePerArm(baseRate: number, mde: number): number | null {
  if (!(baseRate > 0 && baseRate < 1) || !(mde > 0)) return null;
  const p2 = Math.min(0.9999, baseRate * (1 + mde));
  const variance = baseRate * (1 - baseRate) + p2 * (1 - p2);
  return Math.ceil(((Z_975 + Z_80) ** 2 * variance) / (p2 - baseRate) ** 2);
}

export function daysToDetect(dailyVisitors: number, arms: number, baseRate: number, mde: number): number | null {
  const n = sampleSizePerArm(baseRate, mde);
  if (n === null || dailyVisitors <= 0 || arms <= 0) return null;
  return Math.ceil((n * arms) / dailyVisitors);
}
