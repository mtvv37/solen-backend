// POST /jobs/evaluate with "Authorization: Bearer $CRON_SECRET": evaluates every shop with
// running tests or active rollouts, applies guardrails and autonomy, purges old data.
// Schedule it hourly (any cron: GitHub Actions, Fly, Render, Cloud Scheduler).
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import { unauthenticated } from "../shopify.server";
import { evaluateShop, purgeOldData, shopsToEvaluate, type EvaluationReport } from "../services/evaluate.server";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET || "";
  const header = request.headers.get("authorization") || "";
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(secret);
  return secret.length >= 24 && given.length === expected.length && timingSafeEqual(given, expected);
}

export const loader = () => new Response("Method Not Allowed", { status: 405 });

export const action = async ({ request }: ActionFunctionArgs) => {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const reports: Array<EvaluationReport | { shopId: string; error: string }> = [];
  for (const shopId of await shopsToEvaluate()) {
    try {
      const { admin } = await unauthenticated.admin(shopId);
      reports.push(await evaluateShop(shopId, { admin }));
    } catch (err) {
      reports.push({ shopId, error: err instanceof Error ? err.message : String(err) });
    }
  }
  const purged = await purgeOldData();
  return Response.json({ evaluated: reports.length, reports, purged });
};
