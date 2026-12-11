import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { markUninstalled } from "../services/shops.server";

// Shopify removes the theme app embed and the web pixel itself on uninstall.
// We drop the sessions and stop accepting events; data is deleted on shop/redact (48h later).
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  console.log(`[solen] ${topic} for ${shop}`);
  await markUninstalled(shop);
  return new Response();
};
