import type { Prisma } from "@prisma/client";
import db from "../db.server";

export type Actor = "merchant" | "solen";

/** Governance trail: every launch, stop, rollout and setting change, by whom. */
export async function audit(shopId: string, actor: Actor, action: string, targetId: string | null, detail: Record<string, unknown> | null): Promise<void> {
  await db.auditLog.create({
    data: {
      shopId,
      actor,
      action,
      targetId,
      detail: detail ? (JSON.parse(JSON.stringify(detail)) as Prisma.InputJsonValue) : undefined,
    },
  });
}

export async function recentAudit(shopId: string, take = 50) {
  return db.auditLog.findMany({ where: { shopId }, orderBy: { at: "desc" }, take });
}
