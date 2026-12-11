// GET {shop}/apps/solen/preview?token=... through the Shopify app proxy (signed by Shopify).
// Returns the changes of one experiment arm, for the merchant's preview only.
import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { getExperiment } from "../services/experiments.server";
import { verifyPreview } from "../services/preview.server";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.public.appProxy(request);
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop") || "";
  const claims = verifyPreview(url.searchParams.get("token") || "", process.env.SHOPIFY_API_SECRET || "");
  if (!claims || claims.shop !== shop) return reply({ ok: false }, 403);
  const exp = await getExperiment(shop, claims.e);
  const variant = exp?.variants.find((v) => v.key === claims.a);
  if (!exp || !variant) return reply({ ok: false }, 404);
  return reply({ ok: true, name: exp.name, arm: variant.name, pg: exp.pageType, path: exp.pathFilter, ops: variant.ops });
};
