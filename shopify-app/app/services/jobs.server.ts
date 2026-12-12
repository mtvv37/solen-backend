// The evaluation job: every shop with running tests or active rollouts, then the data purge.
// Shared by the built-in scheduler (entry.server.tsx) and POST /jobs/evaluate.

import type { AdminLike } from "./admin-api.server";
import { evaluateShop, purgeOldData, shopsToEvaluate, type EvaluationReport } from "./evaluate.server";

export interface JobReport {
  evaluated: number;
  reports: Array<EvaluationReport | { shopId: string; error: string }>;
  purged: Awaited<ReturnType<typeof purgeOldData>>;
}

export async function runEvaluationJob(adminFor: (shopId: string) => Promise<{ admin: AdminLike }>): Promise<JobReport> {
  const reports: JobReport["reports"] = [];
  for (const shopId of await shopsToEvaluate()) {
    try {
      const { admin } = await adminFor(shopId);
      reports.push(await evaluateShop(shopId, { admin }));
    } catch (err) {
      reports.push({ shopId, error: err instanceof Error ? err.message : String(err) });
    }
  }
  const purged = await purgeOldData();
  return { evaluated: reports.length, reports, purged };
}

/** One log line when the job did something or failed somewhere, null when there is nothing to say. */
export function jobLogLine(report: JobReport): string | null {
  const actions = report.reports.flatMap((r) => ("actions" in r ? r.actions : []));
  const errors = report.reports.flatMap((r) => ("error" in r ? [`${r.shopId}: ${r.error}`] : []));
  const purged = report.purged.visitorDays + report.purged.productDays + report.purged.allocations;
  if (!actions.length && !errors.length && !purged) return null;
  const parts = [`${report.evaluated} shop(s)`];
  if (actions.length) parts.push(`actions ${actions.join(", ")}`);
  if (errors.length) parts.push(`errors ${errors.join(" | ")}`);
  if (purged) parts.push(`purged ${purged} row(s)`);
  return `[solen] evaluation: ${parts.join("; ")}`;
}
