import { useState } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { formatDate, formatPercent, useLocale, useT, type MessageKey } from "../i18n";
import type { Decision } from "../lib/decision";
import type { Op } from "../shared/ops";
import type { SegmentRule } from "../shared/segments";
import { useDescribe } from "../components/ui";

// The learning record (Solen's "experimentation memory" hypothesis): one structure for every test,
// Context -> Observed -> Hypothesis -> Change -> Result. Scoped to this store only.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const done = await db.experiment.findMany({
    where: { shopId: session.shop, status: { in: ["completed", "stopped"] }, outcome: { not: null } },
    include: { variants: true },
    orderBy: { endedAt: "desc" },
    take: 100,
  });
  return {
    learnings: done.map((e) => {
      const result = (e.result ?? null) as (Decision & { days?: number }) | null;
      const shown = e.variants.find((v) => v.key === (e.winner ?? "b")) ?? e.variants.find((v) => v.key !== "control");
      const analysis = result && "analysis" in result ? result.analysis : null;
      const arm = analysis?.arms.find((a) => a.key === shown?.key);
      return {
        id: e.id,
        name: e.name,
        endedAt: e.endedAt?.toISOString() ?? null,
        pageType: e.pageType,
        segment: e.segment as SegmentRule,
        metric: e.metric,
        observation: e.observation,
        hypothesis: e.hypothesis,
        change: (shown?.ops ?? []) as unknown as Op[],
        outcome: e.outcome as string,
        uplift: arm?.upliftMean ?? null,
        upliftLow: arm?.upliftLow ?? null,
        upliftHigh: arm?.upliftHigh ?? null,
        chance: arm?.probBeatControl ?? null,
        visitors: analysis ? analysis.arms.reduce((sum, a) => sum + a.visitors, 0) : null,
        days: result?.days ?? null,
      };
    }),
  };
};

export default function Learnings() {
  const { learnings } = useLoaderData<typeof loader>();
  const t = useT();
  const locale = useLocale();
  const describe = useDescribe();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(learnings, null, 2));
    setCopied(true);
  };
  return (
    <s-page heading={t("learn.title")}>
      {learnings.length ? (
        <s-button slot="secondary-actions" onClick={copy}>
          {copied ? t("learn.copied") : t("learn.copy")}
        </s-button>
      ) : null}
      <s-paragraph>
        <s-text color="subdued">{t("learn.help")}</s-text>
      </s-paragraph>
      {learnings.length ? (
        learnings.map((l) => (
          <s-section key={l.id} heading={`${l.name} · ${formatDate(locale, l.endedAt)}`}>
            <s-stack direction="block" gap="small-200">
              <s-paragraph>
                <s-text type="strong">{t("learn.context")} : </s-text>
                {describe.page(l.pageType)} · {describe.segment(l.segment)} · {describe.metric(l.metric)}
              </s-paragraph>
              {l.observation ? (
                <s-paragraph>
                  <s-text type="strong">{t("learn.observed")} : </s-text>
                  {l.observation}
                </s-paragraph>
              ) : null}
              <s-paragraph>
                <s-text type="strong">{t("learn.hypothesis")} : </s-text>
                {l.hypothesis}
              </s-paragraph>
              <s-paragraph>
                <s-text type="strong">{t("learn.change")} : </s-text>
                {l.change.map((op) => describe.op(op)).join(" ; ")}
              </s-paragraph>
              <s-paragraph>
                <s-text type="strong">{t("learn.result")} : </s-text>
                {t(`outcome.${l.outcome}` as MessageKey)}
                {l.uplift !== null
                  ? ` · ${l.uplift >= 0 ? "+" : ""}${formatPercent(locale, l.uplift)} [${formatPercent(locale, l.upliftLow ?? 0)} ; ${formatPercent(locale, l.upliftHigh ?? 0)}]`
                  : ""}
                {l.chance !== null ? ` · ${formatPercent(locale, l.chance, 0)}` : ""}
                {l.visitors !== null ? ` · ${l.visitors} ${t("common.visitors").toLowerCase()}` : ""}
                {l.days !== null ? ` · ${t("common.days", { n: Math.round(l.days) })}` : ""}
              </s-paragraph>
            </s-stack>
          </s-section>
        ))
      ) : (
        <s-section>
          <s-paragraph>{t("learn.empty")}</s-paragraph>
        </s-section>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
