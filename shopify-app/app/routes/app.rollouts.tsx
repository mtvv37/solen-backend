import { useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { formatDate, formatPercent, useLocale, useT } from "../i18n";
import type { Metric } from "../lib/experiment-input";
import { analyze } from "../lib/stats";
import type { Op } from "../shared/ops";
import { LifecycleError, transitionRollout, type RolloutAction } from "../services/experiments.server";
import { publishRuntimeConfig } from "../services/publish.server";
import { armCounts } from "../services/results.server";
import { Checkbox, ErrorBanner, flag, RiskBadge, StatusBadge, useDescribe } from "../components/ui";

const ACTIONS: RolloutAction[] = ["activate", "revert", "end_holdback", "finalize"];
const ORDER = ["pending", "active", "reverted", "finalized"];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const rollouts = await db.rollout.findMany({ where: { shopId: session.shop }, orderBy: { createdAt: "desc" }, take: 50 });
  const items = await Promise.all(
    rollouts.map(async (ro) => {
      let measure: { on: number; hold: number; p: number } | null = null;
      if (ro.status === "active" && ro.holdback > 0) {
        const metric = ro.experimentId
          ? (((await db.experiment.findUnique({ where: { id: ro.experimentId }, select: { metric: true } }))?.metric ?? "order") as Metric)
          : "order";
        const [on, hold] = await armCounts(ro.id, metric, ["on", "holdback"]);
        if (on.visitors > 0 && hold.visitors > 0) {
          const a = analyze([{ ...hold, key: "holdback" }, { ...on, key: "on" }], "holdback");
          measure = { on: on.conversions / on.visitors, hold: hold.conversions / hold.visitors, p: a.arms.find((x) => x.key === "on")?.probBeatControl ?? 0 };
        }
      }
      return {
        id: ro.id,
        name: ro.name,
        status: ro.status,
        risk: ro.risk,
        pageType: ro.pageType,
        holdback: ro.holdback,
        ops: ro.ops as unknown as Op[],
        experimentId: ro.experimentId,
        startedAt: ro.startedAt?.toISOString() ?? null,
        measure,
      };
    }),
  );
  return { rollouts: items.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)) };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent")) as RolloutAction;
  if (!ACTIONS.includes(intent)) return { error: "invalid_transition" };
  try {
    const changed = await transitionRollout(session.shop, String(form.get("id")), intent, { confirmSensitive: form.get("confirm") === "yes" });
    if (changed) {
      const pub = await publishRuntimeConfig(admin, session.shop);
      if (!pub.ok) return { error: null, message: pub.error };
    }
    return { ok: true };
  } catch (err) {
    if (err instanceof LifecycleError) return { error: err.code };
    throw err;
  }
};

function RolloutCard({ ro }: { ro: ReturnType<typeof useLoaderData<typeof loader>>["rollouts"][number] }) {
  const fetcher = useFetcher<typeof action>();
  const t = useT();
  const locale = useLocale();
  const describe = useDescribe();
  const [confirmed, setConfirmed] = useState(false);
  const busy = fetcher.state !== "idle";
  const act = (intent: RolloutAction) => fetcher.submit({ intent, id: ro.id, confirm: confirmed ? "yes" : "no" }, { method: "POST" });
  const sensitivePending = ro.risk === "sensitive" && ro.status === "pending";
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-stack direction="inline" gap="base" justifyContent="space-between" alignItems="center">
          <s-stack direction="block" gap="small-200">
            <s-text type="strong">{ro.name}</s-text>
            <s-text color="subdued">
              {describe.page(ro.pageType)} · {t("ro.col.holdback")} {ro.holdback} % {ro.startedAt ? `· ${formatDate(locale, ro.startedAt)}` : ""}
            </s-text>
          </s-stack>
          <s-stack direction="inline" gap="small-200">
            <StatusBadge status={ro.status} rollout />
            <RiskBadge risk={ro.risk} />
          </s-stack>
        </s-stack>
        <ErrorBanner code={fetcher.data && "error" in fetcher.data ? fetcher.data.error : null} message={fetcher.data && "message" in fetcher.data ? (fetcher.data.message as string) : null} />
        <s-unordered-list>
          {ro.ops.map((op, i) => (
            <s-list-item key={i}>{describe.op(op)}</s-list-item>
          ))}
        </s-unordered-list>
        {ro.measure ? (
          <s-text color="subdued">
            {t("ro.measure", { on: formatPercent(locale, ro.measure.on, 2), hold: formatPercent(locale, ro.measure.hold, 2), p: formatPercent(locale, ro.measure.p, 0) })}
          </s-text>
        ) : null}
        {sensitivePending ? <Checkbox label={t("exp.sensitive.confirm")} checked={confirmed} onChecked={setConfirmed} /> : null}
        <s-stack direction="inline" gap="base">
          {ro.status === "pending" ? (
            <s-button variant="primary" onClick={() => act("activate")} {...flag("loading", busy)} {...flag("disabled", sensitivePending && !confirmed)}>
              {t("ro.action.activate")}
            </s-button>
          ) : null}
          {ro.status === "active" && ro.holdback > 0 ? (
            <s-button onClick={() => act("end_holdback")} {...flag("loading", busy)}>
              {t("ro.action.end_holdback")}
            </s-button>
          ) : null}
          {ro.status === "active" ? (
            <s-button onClick={() => act("finalize")} {...flag("loading", busy)} accessibilityLabel={t("ro.finalize.help")}>
              {t("ro.action.finalize")}
            </s-button>
          ) : null}
          {ro.status === "pending" || ro.status === "active" ? (
            <s-button tone="critical" variant="tertiary" onClick={() => act("revert")} {...flag("loading", busy)}>
              {t("ro.action.revert")}
            </s-button>
          ) : null}
          {ro.experimentId ? (
            <s-button variant="tertiary" href={`/app/experiments/${ro.experimentId}`}>
              {t("nav.experiments")}
            </s-button>
          ) : null}
        </s-stack>
        {ro.status === "active" ? <s-text color="subdued">{t("ro.finalize.help")}</s-text> : null}
      </s-stack>
    </s-box>
  );
}

export default function Rollouts() {
  const { rollouts } = useLoaderData<typeof loader>();
  const t = useT();
  return (
    <s-page heading={t("ro.title")}>
      <s-paragraph>
        <s-text color="subdued">{t("ro.help")}</s-text>
      </s-paragraph>
      <s-section>
        {rollouts.length ? (
          <s-stack direction="block" gap="base">
            {rollouts.map((ro) => (
              <RolloutCard key={ro.id} ro={ro} />
            ))}
          </s-stack>
        ) : (
          <s-paragraph>{t("ro.empty")}</s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

