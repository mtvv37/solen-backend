// Deterministic bucketing shared by the storefront runtime and the server.
// The same visitor id always lands in the same bucket, on any page, in any browser tab.

/** FNV-1a over UTF-16 code units, finished with the murmur3 mixer for a better spread. */
export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Bucket in [0, size). */
export function bucket(key: string, size: number): number {
  return hash32(key) % size;
}

export interface WeightedArm {
  k: string;
  w: number;
}

/** Is this visitor part of the experiment's traffic share (percent 0–100)? */
export function inTraffic(visitorId: string, salt: string, percent: number): boolean {
  if (percent >= 100) return true;
  if (percent <= 0) return false;
  return bucket(`${salt}:t:${visitorId}`, 10000) < Math.round(percent * 100);
}

/** Weighted, sticky variant pick. Independent from the traffic draw thanks to a different prefix. */
export function pickArm(visitorId: string, salt: string, arms: WeightedArm[]): string | null {
  const total = arms.reduce((sum, a) => sum + Math.max(0, a.w), 0);
  if (total <= 0) return null;
  let r = bucket(`${salt}:v:${visitorId}`, total);
  for (const arm of arms) {
    const w = Math.max(0, arm.w);
    if (r < w) return arm.k;
    r -= w;
  }
  return null;
}

/** Holdback draw for rollouts: true means the visitor keeps the original page. */
export function inHoldback(visitorId: string, salt: string, percent: number): boolean {
  if (percent <= 0) return false;
  return bucket(`${salt}:h:${visitorId}`, 10000) < Math.round(percent * 100);
}
