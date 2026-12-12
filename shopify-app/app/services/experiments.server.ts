// Experiment and rollout lifecycle. Every transition is checked, logged, and published.
// Sensitive changes (prices, promotions, claims, checkout, legal, branding, purchase path)
// always need an explicit human confirmation, whatever the autonomy level.

import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import db from "../db.server";
import { classifyRisk } from "../shared/ops";
import type { ExperimentInput } from "../lib/experiment-input";
import { audit, type Actor } from "./audit.server";
import { withShopLock, type Tx } from "./lock.server";
import { getShop } from "./shops.server";

export class LifecycleError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export function newSalt(): string {
  return randomBytes(6).toString("hex");
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

export async function getExperiment(shopId: string, id: string) {
  return db.experiment.findFirst({ where: { id, shopId }, include: { variants: { orderBy: { key: "asc" } } } });
}

export async function listExperiments(shopId: string) {
  return db.experiment.findMany({ where: { shopId }, orderBy: [{ updatedAt: "desc" }], include: { variants: true } });
}

export async function createExperiment(shopId: string, input: ExperimentInput, opts: { source?: "merchant" | "insight"; actor?: Actor } = {}) {
  const shop = await getShop(shopId);
  const risk = classifyRisk(input.variants.flatMap((v) => v.ops), shop.protectedSelectors);
  const exp = await db.experiment.create({
    data: {
      shopId,
      name: input.name,
      hypothesis: input.hypothesis,
      observation: input.observation,
      pageType: input.pageType,
      pathFilter: input.pathFilter,
      segment: json(input.segment),
      traffic: input.traffic,
      metric: input.metric,
      risk: risk.level,
      riskReasons: risk.reasons,
      source: opts.source ?? "merchant",
      salt: newSalt(),
      variants: { create: input.variants.map((v) => ({ key: v.key, name: v.name, weight: v.weight, ops: json(v.ops) })) },
    },
  });
  await audit(shopId, opts.actor ?? "merchant", "experiment.created", exp.id, { name: exp.name, risk: risk.level });
  return exp;
}

/** Only drafts and queued tests can be edited: changing a live test would invalidate its data. */
export async function updateExperiment(shopId: string, id: string, input: ExperimentInput) {
  const exp = await getExperiment(shopId, id);
  if (!exp) throw new LifecycleError("not_found");
  if (!["draft", "queued"].includes(exp.status)) throw new LifecycleError("not_editable");
  const shop = await getShop(shopId);
  const risk = classifyRisk(input.variants.flatMap((v) => v.ops), shop.protectedSelectors);
  await db.$transaction([
    db.variant.deleteMany({ where: { experimentId: id } }),
    db.experiment.update({
      where: { id },
      data: {
        name: input.name,
        hypothesis: input.hypothesis,
        observation: input.observation,
        pageType: input.pageType,
        pathFilter: input.pathFilter,
        segment: json(input.segment),
        traffic: input.traffic,
        metric: input.metric,
        risk: risk.level,
        riskReasons: risk.reasons,
        approvedAt: null,
        approvedBy: null,
        variants: { create: input.variants.map((v) => ({ key: v.key, name: v.name, weight: v.weight, ops: json(v.ops) })) },
      },
    }),
  ]);
  await audit(shopId, "merchant", "experiment.updated", id, { risk: risk.level });
}

export type ExperimentAction = "queue" | "unqueue" | "start" | "pause" | "resume" | "stop" | "delete";

/** One running test per page type: overlapping tests on the same page would mix their effects. */
async function pageBusy(shopId: string, pageType: string, exceptId: string, client: Tx = db): Promise<boolean> {
  const running = await client.experiment.findMany({ where: { shopId, status: "running", id: { not: exceptId } }, select: { pageType: true } });
  return running.some((r) => r.pageType === pageType || r.pageType === "any" || pageType === "any");
}

// Compare-and-set (see lock.server.ts): applies only if the status is still the one that was read.
// When someone else changed it meanwhile (a merchant, the scheduler), their change stands.
async function moveExperiment(id: string, from: string, data: Prisma.ExperimentUpdateManyMutationInput, client: Tx = db) {
  const { count } = await client.experiment.updateMany({ where: { id, status: from }, data });
  if (count !== 1) throw new LifecycleError("invalid_transition");
}

async function moveRollout(id: string, where: Prisma.RolloutWhereInput, data: Prisma.RolloutUpdateManyMutationInput) {
  const { count } = await db.rollout.updateMany({ where: { ...where, id }, data });
  if (count !== 1) throw new LifecycleError("invalid_transition");
}

/** Start and resume, under the shop lock: the kill switch and page checks and the switch to running are one step. */
async function goLive(
  shopId: string,
  exp: { id: string; pageType: string; status: string },
  data: Prisma.ExperimentUpdateManyMutationInput,
  opts: { resetAllocations: boolean },
) {
  await withShopLock(shopId, async (tx) => {
    const shop = await tx.shop.findUniqueOrThrow({ where: { id: shopId }, select: { paused: true } });
    if (shop.paused) throw new LifecycleError("kill_switch_on");
    if (await pageBusy(shopId, exp.pageType, exp.id, tx)) throw new LifecycleError("page_busy");
    await moveExperiment(exp.id, exp.status, data, tx);
    if (opts.resetAllocations) await tx.allocation.deleteMany({ where: { scopeId: exp.id } });
  });
}

/**
 * Applies a lifecycle action. Returns true when what visitors see changed (caller publishes).
 * `confirmSensitive` is the merchant's explicit checkbox for sensitive changes.
 */
export async function transitionExperiment(
  shopId: string,
  id: string,
  action: ExperimentAction,
  opts: { actor?: Actor; confirmSensitive?: boolean; approver?: string | null; now?: Date } = {},
): Promise<boolean> {
  const exp = await getExperiment(shopId, id);
  if (!exp) throw new LifecycleError("not_found");
  const actor = opts.actor ?? "merchant";
  const now = opts.now ?? new Date();
  const shop = await getShop(shopId);

  switch (action) {
    case "queue":
      if (exp.status !== "draft") throw new LifecycleError("invalid_transition");
      await moveExperiment(id, "draft", { status: "queued" });
      await audit(shopId, actor, "experiment.queued", id, null);
      return false;
    case "unqueue":
      if (exp.status !== "queued") throw new LifecycleError("invalid_transition");
      await moveExperiment(id, "queued", { status: "draft" });
      await audit(shopId, actor, "experiment.unqueued", id, null);
      return false;
    case "start": {
      if (!["draft", "queued"].includes(exp.status)) throw new LifecycleError("invalid_transition");
      if (shop.paused) throw new LifecycleError("kill_switch_on");
      if (exp.risk === "sensitive") {
        if (actor !== "merchant") throw new LifecycleError("sensitive_needs_human");
        if (!opts.confirmSensitive) throw new LifecycleError("sensitive_needs_confirmation");
      }
      await goLive(
        shopId,
        exp,
        {
          status: "running",
          startedAt: now,
          endedAt: null,
          outcome: null,
          winner: null,
          ...(exp.risk === "sensitive" ? { approvedAt: now, approvedBy: opts.approver ?? "merchant" } : {}),
        },
        { resetAllocations: true },
      );
      await audit(shopId, actor, actor === "solen" ? "experiment.auto_started" : "experiment.started", id, { risk: exp.risk });
      return true;
    }
    case "pause":
      if (exp.status !== "running") throw new LifecycleError("invalid_transition");
      await moveExperiment(id, "running", { status: "paused" });
      await audit(shopId, actor, "experiment.paused", id, null);
      return true;
    case "resume":
      if (exp.status !== "paused") throw new LifecycleError("invalid_transition");
      if (shop.paused) throw new LifecycleError("kill_switch_on");
      await goLive(shopId, exp, { status: "running" }, { resetAllocations: false });
      await audit(shopId, actor, "experiment.resumed", id, null);
      return true;
    case "stop": {
      if (!["running", "paused", "queued"].includes(exp.status)) throw new LifecycleError("invalid_transition");
      const wasLive = exp.status === "running";
      await moveExperiment(id, exp.status, { status: "stopped", endedAt: now, outcome: "stopped" });
      await audit(shopId, actor, "experiment.stopped", id, null);
      return wasLive;
    }
    case "delete": {
      if (["running", "paused"].includes(exp.status)) throw new LifecycleError("invalid_transition");
      const { count } = await db.experiment.deleteMany({ where: { id, status: exp.status } });
      if (count !== 1) throw new LifecycleError("invalid_transition");
      await db.allocation.deleteMany({ where: { scopeId: id } });
      await audit(shopId, actor, "experiment.deleted", id, { name: exp.name });
      return false;
    }
  }
}

export type RolloutAction = "activate" | "revert" | "end_holdback" | "finalize";

export async function transitionRollout(
  shopId: string,
  id: string,
  action: RolloutAction,
  opts: { actor?: Actor; confirmSensitive?: boolean; now?: Date; outcome?: string } = {},
): Promise<boolean> {
  const ro = await db.rollout.findFirst({ where: { id, shopId } });
  if (!ro) throw new LifecycleError("not_found");
  const actor = opts.actor ?? "merchant";
  const now = opts.now ?? new Date();
  switch (action) {
    case "activate": {
      if (ro.status !== "pending") throw new LifecycleError("invalid_transition");
      const shop = await getShop(shopId);
      if (shop.paused) throw new LifecycleError("kill_switch_on");
      if (ro.risk === "sensitive" && (actor !== "merchant" || !opts.confirmSensitive)) throw new LifecycleError("sensitive_needs_confirmation");
      await moveRollout(id, { status: "pending" }, { status: "active", startedAt: now });
      await db.allocation.deleteMany({ where: { scopeId: id } });
      await audit(shopId, actor, actor === "solen" ? "rollout.auto_activated" : "rollout.activated", id, { risk: ro.risk });
      return true;
    }
    case "revert": {
      if (!["pending", "active"].includes(ro.status)) throw new LifecycleError("invalid_transition");
      const wasLive = ro.status === "active";
      await moveRollout(id, { status: ro.status }, { status: "reverted", endedAt: now, outcome: opts.outcome ?? "reverted_manual" });
      await audit(shopId, actor, actor === "solen" ? "rollout.auto_reverted" : "rollout.reverted", id, { outcome: opts.outcome ?? "reverted_manual" });
      return wasLive;
    }
    case "end_holdback":
      if (ro.status !== "active" || ro.holdback === 0) throw new LifecycleError("invalid_transition");
      await moveRollout(id, { status: "active", holdback: { gt: 0 } }, { holdback: 0 });
      await audit(shopId, actor, "rollout.holdback_ended", id, null);
      return true;
    case "finalize":
      // The merchant made the change permanent in the theme: Solen stops applying it.
      if (ro.status !== "active") throw new LifecycleError("invalid_transition");
      await moveRollout(id, { status: "active" }, { status: "finalized", endedAt: now, outcome: "finalized" });
      await audit(shopId, actor, "rollout.finalized", id, null);
      return true;
  }
}

/** Creates the rollout of a winning arm. Active right away only in autopilot, for standard changes. */
export async function createRolloutFromWinner(shopId: string, experimentId: string, arm: string, now = new Date()) {
  const exp = await getExperiment(shopId, experimentId);
  if (!exp) throw new LifecycleError("not_found");
  const variant = exp.variants.find((v) => v.key === arm);
  if (!variant || arm === "control") throw new LifecycleError("invalid_arm");
  const shop = await getShop(shopId);
  const auto = shop.autonomy === "autopilot" && exp.risk === "standard" && !shop.paused;
  const ro = await db.rollout.create({
    data: {
      shopId,
      experimentId,
      variantKey: arm,
      name: `${exp.name} · ${variant.name}`,
      pageType: exp.pageType,
      pathFilter: exp.pathFilter,
      segment: {}, // the whole site: every segment
      ops: variant.ops as Prisma.InputJsonValue,
      holdback: shop.holdbackPercent,
      risk: exp.risk,
      salt: newSalt(),
      status: auto ? "active" : "pending",
      startedAt: auto ? now : null,
    },
  });
  await audit(shopId, "solen", auto ? "rollout.auto_activated" : "rollout.proposed", ro.id, { experimentId, arm });
  return ro;
}
