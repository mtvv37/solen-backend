// Per-shop critical sections. The scheduler, POST /jobs/evaluate, a merchant opening the app and
// a second server instance can all act on the same shop at the same moment.
//
// Status changes are compare-and-set (updateMany on the status that was read), so a decision is
// applied once. What compare-and-set cannot protect, an invariant across rows ("one running test
// per page") or the order of config publishes, runs under this lock: a row lock on the shop, held
// for one short transaction, valid across connections and instances.
//
// FOR NO KEY UPDATE, not FOR UPDATE: inserts that reference the shop (audit, allocations) only take
// a key-share lock and are not blocked. Inside `fn`, write the Shop row through `tx` only: an
// update through the global client would wait for this very lock.

import type { Prisma } from "@prisma/client";
import db from "../db.server";

export type Tx = Prisma.TransactionClient;

export async function withShopLock<T>(shopId: string, fn: (tx: Tx) => Promise<T>, opts: { timeoutMs?: number } = {}): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Shop" WHERE "id" = ${shopId} FOR NO KEY UPDATE`;
      return fn(tx);
    },
    { maxWait: 10_000, timeout: opts.timeoutMs ?? 10_000 },
  );
}
