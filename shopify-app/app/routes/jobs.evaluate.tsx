// POST /jobs/evaluate with "Authorization: Bearer $CRON_SECRET": runs the evaluation now
// (guardrails, autonomy, data purge). The server already runs it every hour on its own
// (SOLEN_EVALUATE_EVERY_MINUTES): this endpoint is for an external cron or a manual run.
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import { unauthenticated } from "../shopify.server";
import { runEvaluationJob } from "../services/jobs.server";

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
  return Response.json(await runEvaluationJob((shopId) => unauthenticated.admin(shopId)));
};
