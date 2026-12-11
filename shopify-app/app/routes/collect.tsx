// POST /collect: events from the Solen web pixel. Public endpoint, validated and rate limited.
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { isbot } from "isbot";
import { allowRequest, ingest, MAX_BODY_BYTES, parseCollectBody } from "../services/collect.server";
import { shopIdForWriteKey } from "../services/shops.server";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

const reply = (status: number) => new Response(null, { status, headers: CORS });

// React Router sends GET, HEAD and OPTIONS to the loader: answer CORS preflights here.
export const loader = ({ request }: LoaderFunctionArgs) => reply(request.method === "OPTIONS" ? 204 : 405);

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") return reply(204);
  if (request.method !== "POST") return reply(405);
  if (isbot(request.headers.get("user-agent") || "")) return reply(204);
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) return reply(413);
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return reply(413);
  const parsed = parseCollectBody(text);
  if (!parsed) return reply(400);
  if (!allowRequest(parsed.key)) return reply(429);
  const shopId = await shopIdForWriteKey(parsed.key);
  // Unknown or uninstalled shop: accept silently, store nothing.
  if (!shopId || !parsed.events.length) return reply(204);
  try {
    await ingest(shopId, parsed.events);
  } catch (err) {
    console.error("[solen] collect failed", err);
    return reply(500);
  }
  return reply(204);
};
