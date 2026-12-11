// Shopify managed pricing: plans are defined in the Partner Dashboard, Shopify hosts the plan
// page and creates the charge. The app only checks for an active subscription and redirects.
// Off by default (SOLEN_BILLING=off): the validation phase is free.

import { gql, type AdminLike } from "./admin-api.server";

export function billingEnabled(): boolean {
  return process.env.SOLEN_BILLING === "managed";
}

export async function hasActivePlan(admin: AdminLike): Promise<boolean> {
  const data = await gql<{ currentAppInstallation: { activeSubscriptions: Array<{ status: string }> } }>(admin, `#graphql
    query SolenActivePlan { currentAppInstallation { activeSubscriptions { id name status } } }`);
  return data.currentAppInstallation.activeSubscriptions.some((s) => s.status === "ACTIVE");
}

export function planSelectionUrl(shop: string, appHandle: string): string {
  const store = shop.replace(/\.myshopify\.com$/, "");
  return `https://admin.shopify.com/store/${store}/charges/${appHandle}/pricing_plans`;
}
