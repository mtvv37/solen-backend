import { useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { formatDateTime, formatNumber, formatPercent, useLocale, useT, type MessageKey } from "../i18n";
import { projectTest, type Decision } from "../lib/decision";
import type { Metric } from "../lib/experiment-input";
import { analyze, type Analysis } from "../lib/stats";
import type { Op } from "../shared/ops";
import type { SegmentRule } from "../shared/segments";
import { experimentDecision } from "../services/evaluate.server";
import { getExperiment, LifecycleError, transitionExperiment, type ExperimentAction } from "../services/experiments.server";
import { previewUrl, signPreview } from "../services/preview.server";
import { publishRuntimeConfig } from "../services/publish.server";
import { armCounts, armCountsBy } from "../services/results.server";
import { getShop } from "../services/shops.server";
import { Checkbox, ErrorBanner, flag, RiskBadge, StatusBadge, useDescribe } from "../components/ui";

const DAY_MS = 86_400_000;
const ACTIONS: ExperimentAction[] = ["queue", "unqueue", "start", "pause", "resume", "stop", "delete"];

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await getShop(session.shop);
  const exp = await getExperiment(session.shop, String(params.id));
  if (!exp) throw new Response("Not found", { status: 404 });
  const variants = [...exp.variants].sort((a, b) => (a.key === "control" ? -1 : b.key === "control" ? 1 : a.key.localeCompare(b.key)));
  const keys = variants.map((v) => v.key);
  const counts = exp.startedAt ? await armCounts(exp.id, exp.metric as Metric, keys) : keys.map((key) => ({ key, visitors: 0, conversions: 0, orders: 0, revenueCents: 0 }));
  const days = exp.startedAt ? ((exp.endedAt ?? new Date()).getTime() - exp.startedAt.getTime()) / DAY_MS : 0;

  let decision: Decision | null = null;
  if (exp.status === "running" || exp.status === "paused") decision = (await experimentDecision(exp.id))?.decision ?? null;
  else if (exp.result) decision = exp.result as unknown as Decision;
  const total = counts.reduce((s, c) => s + c.visitors, 0);
  let analysis: Analysis | null = decision && "analysis" in decision ? decision.analysis : null;
  if (!analysis && total > 0) analysis = analyze(counts, "control");

  const projection = exp.status === "running" ? projectTest(counts, "control", days, shop) : null;

  const secret = process.env.SHOPIFY_API_SECRET || "";
  const previews = secret
    ? variants
        .filter((v) => v.key !== "control")
        .map((v) => ({ key: v.key, name: v.name, url: previewUrl(session.shop, exp.pathFilter, signPreview({ shop: session.shop, e: exp.id, a: v.key }, secret)) }))
    : [];

  const history = await db.auditLog.findMany({ where: { shopId: session.shop, targetId: exp.id }, orderBy: { at: "desc" }, take: 30 });

  return {
    exp: {
      id: exp.id,
      name: exp.name,
      hypothesis: exp.hypothesis,
      observation: exp.observation,
      status: exp.status,
      outcome: exp.outcome,
      winner: exp.winner,
      risk: exp.risk,
      riskReasons: exp.riskReasons,
      pageType: exp.pageType,
      segment: exp.segment as SegmentRule,
      traffic: exp.traffic,
      metric: exp.metric,
      approvedAt: exp.approvedAt?.toISOString() ?? null,
    },
    variants: variants.map((v) => ({ key: v.key, name: v.name, weight: v.weight, ops: v.ops as unknown as Op[] })),
    counts,
    analysis,
    decision: decision ? { kind: decision.kind, reasons: decision.kind === "collecting" ? decision.reasons : [], arm: decision.kind === "winner" ? decision.arm : null, pValue: decision.kind === "srm" ? decision.pValue : null } : null,
    breakdown: exp.startedAt ? await armCountsBy(exp.id, exp.metric as Metric, "device") : [],
    days,
    projection,
    previews,
    history: history.map((h) => ({ id: h.id, at: h.at.toISOString(), actor: h.actor, action: h.action })),
    autonomy: shop.autonomy,
    thresholds: { minDays: shop.minDays, minVisitors: shop.minVisitors, minConversions: shop.minConversions },
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { admin, session, redirect } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent")) as ExperimentAction;
  if (!ACTIONS.includes(intent)) return { error: "invalid_transition" };
  try {
    const changed = await transitionExperiment(session.shop, String(params.id), intent, {
      confirmSensitive: form.get("confirm") === "yes",
      approver: session.onlineAccessInfo?.associated_user?.email ?? "merchant",
    });
    if (changed) {
      const pub = await publishRuntimeConfig(admin, session.shop);
      if (!pub.ok) return { error: null, message: pub.error };
    }
  } catch (err) {
    if (err instanceof LifecycleError) return { error: err.code };
    throw err;
  }
  if (intent === "delete") return redirect("/app/experiments");
  return { ok: true };
};

export default function ExperimentDetail() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const t = useT();
  const locale = useLocale();
  const describe = useDescribe();
  const [confirmed, setConfirmed] = useState(false);
  const { exp, analysis, decision } = data;
  const busy = fetcher.state !== "idle";
  const act = (intent: ExperimentAction) => fetcher.submit({ intent, confirm: confirmed ? "yes" : "no" }, { method: "POST" });
  const armName = (key: string) => data.variants.find((v) => v.key === key)?.name ?? key;
  const metricName = describe.metric(exp.metric);

  const reasonText = (r: string) =>
    r === "min_days"
      ? t("exp.reason.min_days", { n: data.thresholds.minDays, d: Math.floor(data.days) + 1 })
      : r === "min_visitors"
        ? t("exp.reason.min_visitors", { n: data.thresholds.minVisitors })
        : r === "min_conversions"
          ? t("exp.reason.min_conversions", { n: data.thresholds.minConversions })
          : t("exp.reason.not_significant");

  const projection = data.projection;
  const projectionText =
    projection?.kind === "on_track" && projection.remaining > 0
      ? t("exp.estimate", { d: projection.remaining })
      : projection?.kind === "bold_only"
        ? t("exp.projection.bold_only", { n: projection.maxDays })
        : projection?.kind === "unlikely"
          ? t("exp.projection.unlikely", { n: projection.maxDays })
          : projection?.kind === "short_of_minimums"
            ? t("exp.projection.short_of_minimums", { n: projection.maxDays })
            : null;
  const projectionWarns = projection?.kind === "unlikely" || projection?.kind === "short_of_minimums";

  let decisionBanner: { tone: "info" | "success" | "warning" | "critical"; text: string } | null = null;
  if (decision?.kind === "collecting") decisionBanner = { tone: "info", text: t("exp.decision.collecting", { reasons: decision.reasons.map(reasonText).join(", ") }) };
  if (decision?.kind === "winner" && decision.arm) {
    const p = analysis?.arms.find((a) => a.key === decision.arm)?.probBeatControl ?? 0;
    decisionBanner = { tone: "success", text: t("exp.decision.winner", { arm: armName(decision.arm), p: formatPercent(locale, p, 0) }) };
  }
  if (decision?.kind === "harmful") decisionBanner = { tone: "critical", text: t("exp.decision.harmful", { metric: metricName }) };
  if (decision?.kind === "no_difference") decisionBanner = { tone: "info", text: t("exp.decision.no_difference", { n: Math.round(data.days) }) };
  if (decision?.kind === "not_enough_traffic") decisionBanner = { tone: "warning", text: t("exp.decision.not_enough_traffic", { n: Math.round(data.days) }) };
  if (decision?.kind === "srm") decisionBanner = { tone: "critical", text: t("exp.decision.srm", { p: (decision.pValue ?? 0).toExponential(1) }) };

  const canStart = exp.status === "draft" || exp.status === "queued";
  const needsConfirm = exp.risk === "sensitive" && canStart;

  return (
    <s-page heading={exp.name} inlineSize="large">
      <s-link slot="breadcrumb-actions" href="/app/experiments">
        {t("nav.experiments")}
      </s-link>
      {canStart ? (
        <s-button slot="primary-action" variant="primary" onClick={() => act("start")} {...flag("loading", busy)} {...flag("disabled", needsConfirm && !confirmed)}>
          {t("exp.action.start")}
        </s-button>
      ) : null}
      {exp.status === "running" ? (
        <s-button slot="secondary-actions" onClick={() => act("pause")} {...flag("loading", busy)}>
          {t("exp.action.pause")}
        </s-button>
      ) : null}
      {exp.status === "paused" ? (
        <s-button slot="primary-action" variant="primary" onClick={() => act("resume")} {...flag("loading", busy)}>
          {t("exp.action.resume")}
        </s-button>
      ) : null}
      {exp.status === "draft" ? (
        <s-button slot="secondary-actions" onClick={() => act("queue")} {...flag("loading", busy)}>
          {t("exp.action.queue")}
        </s-button>
      ) : null}
      {exp.status === "queued" ? (
        <s-button slot="secondary-actions" onClick={() => act("unqueue")} {...flag("loading", busy)}>
          {t("exp.action.unqueue")}
        </s-button>
      ) : null}
      {canStart ? (
        <s-button slot="secondary-actions" href={`/app/experiments/${exp.id}/edit`}>
          {t("exp.action.edit")}
        </s-button>
      ) : null}
      {["running", "paused", "queued"].includes(exp.status) ? (
        <s-button slot="secondary-actions" tone="critical" onClick={() => act("stop")} {...flag("loading", busy)}>
          {t("exp.action.stop")}
        </s-button>
      ) : null}
      {["draft", "queued", "completed", "stopped"].includes(exp.status) ? (
        <s-button slot="secondary-actions" tone="critical" onClick={() => act("delete")} {...flag("loading", busy)}>
          {t("exp.action.delete")}
        </s-button>
      ) : null}

      <ErrorBanner
        code={fetcher.data && "error" in fetcher.data ? fetcher.data.error : null}
        message={fetcher.data && "message" in fetcher.data ? (fetcher.data.message as string) : null}
      />

      <s-section>
        <s-stack direction="block" gap="base">
          <s-stack direction="inline" gap="small-200">
            <StatusBadge status={exp.status} />
            <RiskBadge risk={exp.risk} />
            {exp.outcome ? <s-badge>{t(`outcome.${exp.outcome}` as MessageKey)}</s-badge> : null}
          </s-stack>
          <s-text color="subdued">
            {t("exp.detail.target", { page: describe.page(exp.pageType), segment: describe.segment(exp.segment), traffic: exp.traffic, metric: metricName })}
          </s-text>
          <s-paragraph>
            <s-text type="strong">{t("exp.detail.hypothesis")} : </s-text>
            {exp.hypothesis}
          </s-paragraph>
          {exp.observation ? (
            <s-paragraph>
              <s-text type="strong">{t("exp.detail.observation")} : </s-text>
              {exp.observation}
            </s-paragraph>
          ) : null}
          {exp.status === "queued" ? <s-text color="subdued">{t("exp.queue.help", { level: t(`autonomy.${data.autonomy}` as MessageKey) })}</s-text> : null}
        </s-stack>
      </s-section>

      {exp.risk === "sensitive" ? (
        <s-banner tone="warning" heading={t("exp.sensitive.title")}>
          <s-stack direction="block" gap="base">
            <s-paragraph>{t("exp.sensitive.text", { reasons: exp.riskReasons.map((r) => t(`risk.${r}` as MessageKey)).join(", ") })}</s-paragraph>
            {needsConfirm ? <Checkbox label={t("exp.sensitive.confirm")} checked={confirmed} onChecked={setConfirmed} /> : null}
          </s-stack>
        </s-banner>
      ) : null}

      <s-section heading={t("exp.results")}>
        <s-stack direction="block" gap="base">
          {decisionBanner ? <s-banner tone={decisionBanner.tone}>{decisionBanner.text}</s-banner> : null}
          {analysis ? (
            <s-table>
              <s-table-header-row>
                <s-table-header listSlot="primary">{t("exp.col.arm")}</s-table-header>
                <s-table-header format="numeric">{t("common.visitors")}</s-table-header>
                <s-table-header format="numeric">{t("common.conversions")}</s-table-header>
                <s-table-header format="numeric">{t("common.rate")}</s-table-header>
                <s-table-header format="numeric">{t("exp.col.uplift")}</s-table-header>
                <s-table-header format="numeric">{t("exp.col.chance")}</s-table-header>
              </s-table-header-row>
              <s-table-body>
                {analysis.arms.map((a) => (
                  <s-table-row key={a.key}>
                    <s-table-cell>{armName(a.key)}</s-table-cell>
                    <s-table-cell>{formatNumber(locale, a.visitors)}</s-table-cell>
                    <s-table-cell>{formatNumber(locale, a.conversions)}</s-table-cell>
                    <s-table-cell>{formatPercent(locale, a.rate, 2)}</s-table-cell>
                    <s-table-cell>
                      {a.upliftMean === undefined
                        ? "—"
                        : `${a.upliftMean >= 0 ? "+" : ""}${formatPercent(locale, a.upliftMean)} [${formatPercent(locale, a.upliftLow ?? 0)} ; ${formatPercent(locale, a.upliftHigh ?? 0)}]`}
                    </s-table-cell>
                    <s-table-cell>{a.probBeatControl === undefined ? "—" : formatPercent(locale, a.probBeatControl, 0)}</s-table-cell>
                  </s-table-row>
                ))}
              </s-table-body>
            </s-table>
          ) : (
            <s-text color="subdued">{t("exp.results.empty")}</s-text>
          )}
          {projectionText ? <s-text tone={projectionWarns ? "caution" : undefined} color={projectionWarns ? undefined : "subdued"}>{projectionText}</s-text> : null}
        </s-stack>
      </s-section>

      {data.breakdown.length ? (
        <s-section heading={t("exp.breakdown")}>
          <s-table>
            <s-table-header-row>
              <s-table-header>{t("exp.col.arm")}</s-table-header>
              <s-table-header>{t("form.device")}</s-table-header>
              <s-table-header format="numeric">{t("common.visitors")}</s-table-header>
              <s-table-header format="numeric">{t("common.rate")}</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.breakdown.map((b) => (
                <s-table-row key={`${b.arm}-${b.value}`}>
                  <s-table-cell>{armName(b.arm)}</s-table-cell>
                  <s-table-cell>{b.value === "unknown" ? "—" : t(`device.${b.value}` as MessageKey)}</s-table-cell>
                  <s-table-cell>{formatNumber(locale, b.visitors)}</s-table-cell>
                  <s-table-cell>{formatPercent(locale, b.visitors ? b.conversions / b.visitors : 0, 2)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        </s-section>
      ) : null}

      <s-section heading={t("exp.changes")}>
        <s-stack direction="block" gap="base">
          {data.variants
            .filter((v) => v.key !== "control")
            .map((v) => {
              const preview = data.previews.find((p) => p.key === v.key);
              return (
                <s-box key={v.key} padding="base" borderWidth="base" borderRadius="base">
                  <s-stack direction="block" gap="small-200">
                    <s-stack direction="inline" gap="base" justifyContent="space-between" alignItems="center">
                      <s-text type="strong">
                        {v.name} ({v.weight})
                      </s-text>
                      {preview ? (
                        <s-button href={preview.url} target="_blank" accessibilityLabel={t("exp.preview.help")}>
                          {t("exp.preview")}
                        </s-button>
                      ) : null}
                    </s-stack>
                    <s-unordered-list>
                      {v.ops.map((op, i) => (
                        <s-list-item key={i}>{describe.op(op)}</s-list-item>
                      ))}
                    </s-unordered-list>
                  </s-stack>
                </s-box>
              );
            })}
          <s-text color="subdued">{t("exp.preview.help")}</s-text>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading={t("exp.timeline")}>
        <s-stack direction="block" gap="small-200">
          {data.history.map((h) => (
            <s-stack key={h.id} direction="block" gap="small-400">
              <s-text>{t(`audit.${h.action}` as MessageKey)}</s-text>
              <s-text color="subdued">
                {t(`actor.${h.actor}` as MessageKey)} · {formatDateTime(locale, h.at)}
              </s-text>
            </s-stack>
          ))}
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
