// The JSON the server publishes to the app-data metafield `solen.runtime`,
// read by the theme app embed on every storefront page. Short keys keep the page light.

import type { Op } from "./ops";
import type { PageType, SegmentRule } from "./segments";

export const RUNTIME_CONFIG_VERSION = 1;
/** Hard ceiling for the published JSON. The storefront page carries it inline. */
export const RUNTIME_CONFIG_MAX_BYTES = 48 * 1024;

export interface RuntimeArm {
  /** Variant key: "control", "b", "c". */
  k: string;
  /** Allocation weight. */
  w: number;
  /** Operations; empty for control. */
  o: Op[];
}

export interface RuntimeExperiment {
  id: string;
  /** Assignment salt. Changing it reshuffles visitors, so it only changes on a restart. */
  salt: string;
  pg: PageType;
  /** Optional "URL path contains" filter. */
  path?: string;
  seg?: SegmentRule;
  /** Share of eligible visitors who enter the experiment, 0–100. */
  tr: number;
  arms: RuntimeArm[];
}

export interface RuntimeRollout {
  id: string;
  salt: string;
  pg: PageType;
  path?: string;
  seg?: SegmentRule;
  /** Holdback percent: these visitors keep the original page so the effect stays measurable. */
  hb: number;
  o: Op[];
}

export interface RuntimeConfig {
  v: number;
  /** Revision, increases on every publish. */
  rev: number;
  /** Global kill switch: the runtime does nothing at all. */
  paused?: boolean;
  x: RuntimeExperiment[];
  r: RuntimeRollout[];
}

export const EMPTY_RUNTIME_CONFIG: RuntimeConfig = { v: RUNTIME_CONFIG_VERSION, rev: 0, x: [], r: [] };

export function serializeRuntimeConfig(cfg: RuntimeConfig): string {
  const json = JSON.stringify(cfg);
  const bytes = new TextEncoder().encode(json).length;
  if (bytes > RUNTIME_CONFIG_MAX_BYTES) {
    throw new Error(`runtime_config_too_large:${bytes}`);
  }
  return json;
}

export function appliesToPage(
  target: { pg: PageType; path?: string },
  page: { type: PageType | null; path: string },
): boolean {
  if (target.pg !== "any" && target.pg !== page.type) return false;
  if (target.path && !page.path.toLowerCase().includes(target.path.toLowerCase())) return false;
  return true;
}

/** Paths where the runtime must never act. */
export function isExcludedPath(path: string): boolean {
  return /^\/(checkouts?|account|policies|apps|admin|services|wpm@|cdn)(\/|$)/i.test(path) || /\/(checkouts?|account)\//i.test(path);
}
