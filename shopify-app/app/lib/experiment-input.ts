// Validation of the experiment form. Pure: used by the admin action and by tests.

import { validateOps, type Op } from "../shared/ops";
import { DEVICES, PAGE_TYPES, SOURCES, VISITOR_TYPES, type PageType, type SegmentRule } from "../shared/segments";

export const METRICS = ["order", "add_to_cart", "checkout"] as const;
export type Metric = (typeof METRICS)[number];
export const VARIANT_KEYS = ["control", "b", "c"] as const;

export interface VariantInput {
  key: string;
  name: string;
  weight: number;
  ops: Op[];
}

export interface ExperimentInput {
  name: string;
  hypothesis: string;
  observation: string | null;
  pageType: PageType;
  pathFilter: string | null;
  segment: SegmentRule;
  traffic: number;
  metric: Metric;
  variants: VariantInput[];
}

export type FieldErrors = Record<string, string>;

function list<T extends string>(raw: unknown, allowed: readonly T[]): T[] {
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return Array.from(new Set(arr.map(String).filter((v): v is T => (allowed as readonly string[]).includes(v))));
}

export function parseExperimentInput(raw: Record<string, unknown>): { ok: true; value: ExperimentInput } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80 || /[<>]/.test(name)) errors.name = "length_2_80";
  const hypothesis = String(raw.hypothesis ?? "").trim();
  if (hypothesis.length < 10 || hypothesis.length > 600) errors.hypothesis = "length_10_600";
  const observation = String(raw.observation ?? "").trim() || null;
  if (observation && observation.length > 600) errors.observation = "length_0_600";

  const pageType = String(raw.pageType ?? "") as PageType;
  if (!(PAGE_TYPES as readonly string[]).includes(pageType)) errors.pageType = "invalid";
  const pathFilter = String(raw.pathFilter ?? "").trim() || null;
  if (pathFilter && (pathFilter.length > 120 || /[<>"'\s]/.test(pathFilter))) errors.pathFilter = "invalid";

  const seg = (raw.segment ?? {}) as Record<string, unknown>;
  const country = (Array.isArray(seg.country) ? seg.country : String(seg.country ?? "").split(/[\s,;]+/))
    .map((c) => String(c).trim().toUpperCase())
    .filter(Boolean);
  if (country.length > 30 || country.some((c) => !/^[A-Z]{2}$/.test(c))) errors.country = "iso_codes";
  const segment: SegmentRule = {};
  const device = list(seg.device, DEVICES);
  const visitor = list(seg.visitor, VISITOR_TYPES);
  const source = list(seg.source, SOURCES);
  if (device.length && device.length < DEVICES.length) segment.device = device;
  if (visitor.length && visitor.length < VISITOR_TYPES.length) segment.visitor = visitor;
  if (source.length && source.length < SOURCES.length) segment.source = source;
  if (country.length) segment.country = Array.from(new Set(country));

  const traffic = Number(raw.traffic);
  if (!Number.isInteger(traffic) || traffic < 1 || traffic > 100) errors.traffic = "between_1_100";
  const metric = String(raw.metric ?? "order") as Metric;
  if (!METRICS.includes(metric)) errors.metric = "invalid";

  const rawVariants = Array.isArray(raw.variants) ? (raw.variants as Array<Record<string, unknown>>) : [];
  const variants: VariantInput[] = [];
  rawVariants.forEach((v, i) => {
    const key = VARIANT_KEYS[i];
    if (!key) return;
    const vname = String(v.name ?? "").trim() || (key === "control" ? "Original" : `Variant ${key.toUpperCase()}`);
    const weight = Number(v.weight ?? 50);
    if (!Number.isInteger(weight) || weight < 1 || weight > 100) errors[`variants.${i}.weight`] = "between_1_100";
    if (key === "control") {
      variants.push({ key, name: vname.slice(0, 60), weight, ops: [] });
      return;
    }
    const ops = validateOps(v.ops ?? []);
    if (!ops.ok) errors[`variants.${i}.ops${ops.index !== undefined ? `.${ops.index}` : ""}`] = ops.error;
    else if (!ops.value.length) errors[`variants.${i}.ops`] = "at_least_one_change";
    else variants.push({ key, name: vname.slice(0, 60), weight, ops: ops.value });
  });
  if (rawVariants.length < 2) errors.variants = "control_and_one_variant";
  if (rawVariants.length > VARIANT_KEYS.length) errors.variants = "at_most_two_variants";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { name, hypothesis, observation, pageType, pathFilter, segment, traffic, metric, variants },
  };
}
