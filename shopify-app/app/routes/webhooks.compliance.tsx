// Mandatory privacy webhooks (customers/data_request, customers/redact, shop/redact).
// Solen stores no customer personal data: visitor ids are random first-party ids, never linked
// to a Shopify customer, email, name or address. So there is nothing to export or redact for a
// customer. shop/redact deletes everything held for the shop.
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { normalizeTopic } from "../lib/topics";
import { deleteShopData } from "../services/shops.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  const t = normalizeTopic(String(topic));
  console.log(`[solen] compliance ${t} for ${shop}`);
  if (t === "SHOP_REDACT") await deleteShopData(shop);
  // CUSTOMERS_DATA_REQUEST and CUSTOMERS_REDACT: no customer data is stored (see above).
  return new Response();
};
