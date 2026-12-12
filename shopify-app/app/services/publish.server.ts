// Publishes what the storefront should run to the app-data metafield solen.runtime.
// Called after every change that affects visitors (start, stop, rollout, kill switch).

import db from "../db.server";
import { compileRuntimeConfig } from "../lib/compile";
import { serializeRuntimeConfig, type RuntimeConfig } from "../shared/runtime-config";
import { gql, userErrorMessage, type AdminLike, type UserError } from "./admin-api.server";
import { withShopLock, type Tx } from "./lock.server";
import { ensureAppInstallationId, getShop } from "./shops.server";

export const RUNTIME_NAMESPACE = "solen";
export const RUNTIME_KEY = "runtime";

export async function buildRuntimeConfig(shopId: string, rev: number, client: Tx = db): Promise<RuntimeConfig> {
  const shop = await client.shop.findUniqueOrThrow({ where: { id: shopId }, select: { paused: true } });
  const [experiments, rollouts] = await Promise.all([
    client.experiment.findMany({ where: { shopId, status: "running" }, include: { variants: true } }),
    client.rollout.findMany({ where: { shopId, status: "active" } }),
  ]);
  return compileRuntimeConfig({ paused: shop.paused, rev, experiments, rollouts });
}

const METAFIELDS_SET = `#graphql
  mutation SolenRuntimeSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) { metafields { id } userErrors { field message code } }
  }`;

export type PublishResult = { ok: true; rev: number; bytes: number } | { ok: false; error: string };

export async function publishRuntimeConfig(admin: AdminLike, shopId: string): Promise<PublishResult> {
  try {
    const ownerId = await ensureAppInstallationId(admin, await getShop(shopId));
    // Under the shop lock, publishes take turns and each one is built from the state at its turn:
    // an older snapshot can never overwrite a newer one (a kill switch, a stopped test).
    return await withShopLock(
      shopId,
      async (tx): Promise<PublishResult> => {
        const { configRev } = await tx.shop.findUniqueOrThrow({ where: { id: shopId }, select: { configRev: true } });
        const rev = configRev + 1;
        const value = serializeRuntimeConfig(await buildRuntimeConfig(shopId, rev, tx));
        const data = await gql<{ metafieldsSet: { userErrors: UserError[] } }>(admin, METAFIELDS_SET, {
          metafields: [{ ownerId, namespace: RUNTIME_NAMESPACE, key: RUNTIME_KEY, type: "json", value }],
        });
        const error = userErrorMessage(data.metafieldsSet.userErrors);
        if (error) throw new Error(error);
        await tx.shop.update({ where: { id: shopId }, data: { configRev: rev, publishedAt: new Date(), publishError: null } });
        return { ok: true, rev, bytes: Buffer.byteLength(value) };
      },
      { timeoutMs: 30_000 },
    );
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await db.shop.update({ where: { id: shopId }, data: { publishError: error.slice(0, 500) } });
    return { ok: false, error };
  }
}
