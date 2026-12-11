// Editable form state <-> API payload. Pure, so the round trip is tested.

import type { InsertPosition, MovePosition, Op, OpType } from "../shared/ops";
import type { SegmentRule } from "../shared/segments";
import { recipe } from "./recipes";

export interface OpDraft {
  /** Stable React key: removing a change in the middle must not shift the others' fields. */
  key: string;
  t: OpType;
  s: string;
  v: string;
  p: InsertPosition | MovePosition;
  k: "note" | "badge";
  css: string;
  to: string;
}

export interface VariantDraft {
  name: string;
  weight: number;
  ops: OpDraft[];
}

export interface ExperimentDraft {
  name: string;
  hypothesis: string;
  observation: string;
  pageType: string;
  pathFilter: string;
  device: string[];
  visitor: string[];
  source: string[];
  country: string;
  traffic: number;
  metric: string;
  variants: VariantDraft[];
}

const newKey = () => Math.random().toString(36).slice(2, 10);

export const emptyOp = (): OpDraft => ({ key: newKey(), t: "text", s: "", v: "", p: "after", k: "note", css: "", to: "" });

export function parseCss(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/[\n;]+/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const prop = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (prop && value) out[prop] = value;
  }
  return out;
}

export function opFromDraft(o: OpDraft): Record<string, unknown> {
  switch (o.t) {
    case "text":
      return { t: "text", s: o.s, v: o.v };
    case "insert":
      return { t: "insert", s: o.s, p: o.p, v: o.v, k: o.k };
    case "hide":
      return { t: "hide", s: o.s };
    case "style":
      return { t: "style", s: o.s, c: parseCss(o.css) };
    case "move":
      return { t: "move", s: o.s, to: o.to, p: o.p === "before" ? "before" : "after" };
  }
}

export function opToDraft(op: Op): OpDraft {
  const base = emptyOp();
  switch (op.t) {
    case "text":
      return { ...base, t: "text", s: op.s, v: op.v };
    case "insert":
      return { ...base, t: "insert", s: op.s, v: op.v, p: op.p, k: op.k ?? "note" };
    case "hide":
      return { ...base, t: "hide", s: op.s };
    case "style":
      return { ...base, t: "style", s: op.s, css: Object.entries(op.c).map(([k, v]) => `${k}: ${v}`).join("\n") };
    case "move":
      return { ...base, t: "move", s: op.s, to: op.to, p: op.p };
  }
}

export function draftToPayload(d: ExperimentDraft): Record<string, unknown> {
  return {
    name: d.name,
    hypothesis: d.hypothesis,
    observation: d.observation,
    pageType: d.pageType,
    pathFilter: d.pathFilter,
    segment: { device: d.device, visitor: d.visitor, source: d.source, country: d.country },
    traffic: d.traffic,
    metric: d.metric,
    variants: d.variants.map((v, i) => (i === 0 ? { name: v.name, weight: v.weight } : { name: v.name, weight: v.weight, ops: v.ops.map(opFromDraft) })),
  };
}

export function emptyDraft(prefill: { recipe?: string | null; device?: string | null; source?: string | null; visitor?: string | null; observation?: string | null; pageType?: string | null } = {}): ExperimentDraft {
  const r = prefill.recipe ? recipe(prefill.recipe) : undefined;
  const draft: ExperimentDraft = {
    name: "",
    hypothesis: "",
    observation: prefill.observation ?? "",
    pageType: r?.pageType ?? prefill.pageType ?? "product",
    pathFilter: "",
    device: prefill.device ? [prefill.device] : (r?.defaultSegment?.device ?? []),
    visitor: prefill.visitor ? [prefill.visitor] : [],
    source: prefill.source ? [prefill.source] : [],
    country: "",
    traffic: 100,
    metric: "order",
    variants: [
      { name: "Original", weight: 50, ops: [] },
      { name: "B", weight: 50, ops: r ? r.ops("").map(opToDraft) : [emptyOp()] },
    ],
  };
  return draft;
}

export function draftFromExperiment(exp: {
  name: string;
  hypothesis: string;
  observation: string | null;
  pageType: string;
  pathFilter: string | null;
  segment: unknown;
  traffic: number;
  metric: string;
  variants: Array<{ key: string; name: string; weight: number; ops: unknown }>;
}): ExperimentDraft {
  const seg = (exp.segment ?? {}) as SegmentRule;
  const sorted = [...exp.variants].sort((a, b) => (a.key === "control" ? -1 : b.key === "control" ? 1 : a.key.localeCompare(b.key)));
  return {
    name: exp.name,
    hypothesis: exp.hypothesis,
    observation: exp.observation ?? "",
    pageType: exp.pageType,
    pathFilter: exp.pathFilter ?? "",
    device: seg.device ?? [],
    visitor: seg.visitor ?? [],
    source: seg.source ?? [],
    country: (seg.country ?? []).join(", "),
    traffic: exp.traffic,
    metric: exp.metric,
    variants: sorted.map((v) => ({ name: v.name, weight: v.weight, ops: Array.isArray(v.ops) ? (v.ops as Op[]).map(opToDraft) : [] })),
  };
}
