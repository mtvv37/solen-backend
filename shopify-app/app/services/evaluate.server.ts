// The loop that closes Observe -> Test -> Learn. Runs every hour inside the server (scheduler.server.ts),
// on POST /jobs/evaluate, and when the merchant opens the app. Runs may overlap: every status change
// is compare-and-set, so each decision is applied once. What it may do on its own depends on the
// autonomy level:
//
//   validation  stops harmful variants, pauses broken splits. Everything else waits for a click.
//   auto_test   + starts queued standard tests when their page is free.
//   autopilot   + ships winning standard changes to the whole site, with a holdback.
//
// Guardrails act at every level: protecting revenue never waits for a human.

import type { Prisma } from "@prisma/client";
import db from "../db.server";
import { decide, rolloutHurts, type Decision } from "../lib/decision";
import type { Metric } from "../lib/experiment-input";
import type { AdminLike } from "./admin-api.server";
import { audit } from "./audit.server";
import { createRolloutFromWinner, LifecycleError, transitionExperiment, transitionRollout } from "./experiments.server";
import { publishRuntimeConfig } from "./publish.server";
import { armCounts } from "./results.server";
import { getShop } from "./shops.server";

const DAY_MS = 86_400_000;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

export interface EvaluationReport {
  shopId: string;
  actions: string[];
  published: boolean | null;
}

export async function experimentDecision(experimentId: string, now = new Date()): Promise<{ decision: Decision; days: number } | null> {
  const exp = await db.experiment.findUnique({ where: { id: experimentId }, include: { variants: true, shop: true } });
  if (!exp || !exp.startedAt) return null;
  const keys = exp.variants.map((v) => v.key).sort((a, b) => (a === "control" ? -1 : b === "control" ? 1 : a.localeCompare(b)));
  const arms = await armCounts(exp.id, exp.metric as Metric, keys);
  const days = (now.getTime() - exp.startedAt.getTime()) / DAY_MS;
  const decision = decide({
    arms,
    weights: Object.fromEntries(exp.variants.map((v) => [v.key, v.weight])),
    control: "control",
    days,
    settings: {
      confidence: exp.shop.confidence,
      minVisitors: exp.shop.minVisitors,
      minConversions: exp.shop.minConversions,
      minDays: exp.shop.minDays,
      maxDays: exp.shop.maxDays,
    },
  });
  return { decision, days };
}

export async function evaluateShop(shopId: string, opts: { admin?: AdminLike | null; now?: Date } = {}): Promise<EvaluationReport> {
  const now = opts.now ?? new Date();
  const shop = await getShop(shopId);
  const actions: string[] = [];
  let changed = false;

  // 1. Running experiments.
  const running = await db.experiment.findMany({ where: { shopId, status: "running" } });
  for (const exp of running) {
    const res = await experimentDecision(exp.id, now);
    if (!res) continue;
    const { decision } = res;
    if (decision.kind === "collecting") continue;
    // Compare-and-set on "running": when another evaluation or the merchant acted first, skip.
    if (decision.kind === "srm") {
      const paused = await db.experiment.updateMany({ where: { id: exp.id, status: "running" }, data: { status: "paused", outcome: "srm", result: json(decision) } });
      if (paused.count === 0) continue;
      await audit(shopId, "solen", "experiment.paused_srm", exp.id, { pValue: decision.pValue });
      actions.push(`paused_srm:${exp.id}`);
      changed = true;
      continue;
    }
    const outcome = decision.kind === "no_difference" || decision.kind === "not_enough_traffic" ? decision.kind : decision.kind === "winner" ? "winner" : "harmful";
    const ended = await db.experiment.updateMany({
      where: { id: exp.id, status: "running" },
      data: {
        status: decision.kind === "harmful" ? "stopped" : "completed",
        endedAt: now,
        outcome,
        winner: decision.kind === "winner" ? decision.arm : null,
        result: json({ ...decision, days: res.days }),
      },
    });
    if (ended.count === 0) continue;
    await audit(shopId, "solen", decision.kind === "harmful" ? "experiment.stopped_harmful" : `experiment.completed_${outcome}`, exp.id, {
      arms: decision.kind === "harmful" ? decision.arms : undefined,
      winner: decision.kind === "winner" ? decision.arm : undefined,
    });
    actions.push(`${outcome}:${exp.id}`);
    changed = true;
    if (decision.kind === "winner") {
      const ro = await createRolloutFromWinner(shopId, exp.id, decision.arm, now);
      actions.push(`${ro.status === "active" ? "rollout_active" : "rollout_proposed"}:${ro.id}`);
    }
  }

  // 2. Active rollouts: revert if the holdback shows the change hurts.
  const rollouts = await db.rollout.findMany({ where: { shopId, status: "active", holdback: { gt: 0 } } });
  for (const ro of rollouts) {
    const metric = ro.experimentId
      ? (((await db.experiment.findUnique({ where: { id: ro.experimentId }, select: { metric: true } }))?.metric ?? "order") as Metric)
      : "order";
    const [on, holdback] = await armCounts(ro.id, metric, ["on", "holdback"]);
    if (rolloutHurts(on, holdback).hurts) {
      try {
        await transitionRollout(shopId, ro.id, "revert", { actor: "solen", now, outcome: "reverted_harmful" });
      } catch (err) {
        if (err instanceof LifecycleError) continue; // reverted or finalized meanwhile
        throw err;
      }
      actions.push(`rollout_reverted:${ro.id}`);
      changed = true;
    }
  }

  // 3. Queue: start the next standard test on each free page, if the merchant allowed it.
  if (!shop.paused && shop.autonomy !== "validation") {
    const queued = await db.experiment.findMany({ where: { shopId, status: "queued", risk: "standard" }, orderBy: { createdAt: "asc" } });
    for (const exp of queued) {
      try {
        if (await transitionExperiment(shopId, exp.id, "start", { actor: "solen", now })) {
          actions.push(`auto_started:${exp.id}`);
          changed = true;
        }
      } catch (err) {
        if (!(err instanceof LifecycleError)) throw err; // page busy: try again next run
      }
    }
  }

  let published: boolean | null = null;
  if (changed && opts.admin) published = (await publishRuntimeConfig(opts.admin, shopId)).ok;
  return { shopId, actions, published };
}

/** Shops with something to evaluate. */
export async function shopsToEvaluate(): Promise<string[]> {
  const rows = await db.shop.findMany({
    where: {
      uninstalledAt: null,
      OR: [
        { experiments: { some: { status: { in: ["running", "queued"] } } } },
        { rollouts: { some: { status: "active" } } },
      ],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** Drops funnel rows past the shop's retention, and visitor rows of tests finished long ago. */
export async function purgeOldData(now = new Date()): Promise<{ visitorDays: number; productDays: number; allocations: number }> {
  const shops = await db.shop.findMany({ select: { id: true, retentionDays: true } });
  let visitorDays = 0;
  let productDays = 0;
  let allocations = 0;
  for (const s of shops) {
    const cutoff = new Date(now.getTime() - s.retentionDays * DAY_MS);
    visitorDays += (await db.visitorDay.deleteMany({ where: { shopId: s.id, day: { lt: cutoff } } })).count;
    productDays += (await db.productDay.deleteMany({ where: { shopId: s.id, day: { lt: cutoff } } })).count;
    const done = await db.experiment.findMany({ where: { shopId: s.id, status: { in: ["completed", "stopped"] }, endedAt: { lt: cutoff } }, select: { id: true } });
    const doneRollouts = await db.rollout.findMany({ where: { shopId: s.id, status: { in: ["reverted", "finalized"] }, endedAt: { lt: cutoff } }, select: { id: true } });
    const scopes = [...done, ...doneRollouts].map((r) => r.id);
    if (scopes.length) allocations += (await db.allocation.deleteMany({ where: { scopeId: { in: scopes } } })).count;
    await db.visitorAlias.deleteMany({ where: { shopId: s.id, updatedAt: { lt: cutoff } } });
    await db.orderSeen.deleteMany({ where: { shopId: s.id, seenAt: { lt: cutoff } } });
  }
  return { visitorDays, productDays, allocations };
}
