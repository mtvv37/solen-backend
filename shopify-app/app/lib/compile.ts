// Turns database rows into the runtime config published to the storefront. Pure and tested:
// what is published is exactly the running experiments and active rollouts, nothing else.

import { validateOps, type Op } from "../shared/ops";
import { RUNTIME_CONFIG_VERSION, type RuntimeConfig } from "../shared/runtime-config";
import { isEmptyRule, PAGE_TYPES, type PageType, type SegmentRule } from "../shared/segments";

export interface CompileExperiment {
  id: string;
  status: string;
  salt: string;
  pageType: string;
  pathFilter: string | null;
  segment: unknown;
  traffic: number;
  variants: Array<{ key: string; weight: number; ops: unknown }>;
}

export interface CompileRollout {
  id: string;
  status: string;
  salt: string;
  pageType: string;
  pathFilter: string | null;
  segment: unknown;
  holdback: number;
  ops: unknown;
}

function safeOps(raw: unknown): Op[] {
  const r = validateOps(raw);
  return r.ok ? r.value : [];
}

function pageType(raw: string): PageType {
  return (PAGE_TYPES as readonly string[]).includes(raw) ? (raw as PageType) : "any";
}

function segment(raw: unknown): SegmentRule | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rule = raw as SegmentRule;
  return isEmptyRule(rule) ? undefined : rule;
}

export function compileRuntimeConfig(input: {
  paused: boolean;
  rev: number;
  experiments: CompileExperiment[];
  rollouts: CompileRollout[];
}): RuntimeConfig {
  if (input.paused) return { v: RUNTIME_CONFIG_VERSION, rev: input.rev, paused: true, x: [], r: [] };
  const x = input.experiments
    .filter((e) => e.status === "running")
    .map((e) => {
      const seg = segment(e.segment);
      return {
        id: e.id,
        salt: e.salt,
        pg: pageType(e.pageType),
        ...(e.pathFilter ? { path: e.pathFilter } : {}),
        ...(seg ? { seg } : {}),
        tr: Math.min(100, Math.max(0, e.traffic)),
        arms: [...e.variants]
          .sort((a, b) => (a.key === "control" ? -1 : b.key === "control" ? 1 : a.key.localeCompare(b.key)))
          .map((v) => ({ k: v.key, w: Math.max(0, v.weight), o: v.key === "control" ? [] : safeOps(v.ops) })),
      };
    });
  const r = input.rollouts
    .filter((ro) => ro.status === "active")
    .map((ro) => {
      const seg = segment(ro.segment);
      return {
        id: ro.id,
        salt: ro.salt,
        pg: pageType(ro.pageType),
        ...(ro.pathFilter ? { path: ro.pathFilter } : {}),
        ...(seg ? { seg } : {}),
        hb: Math.min(50, Math.max(0, ro.holdback)),
        o: safeOps(ro.ops),
      };
    });
  return { v: RUNTIME_CONFIG_VERSION, rev: input.rev, x, r };
}
