import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { formatDate, useLocale, useT } from "../i18n";
import type { SegmentRule } from "../shared/segments";
import { listExperiments } from "../services/experiments.server";
import { RiskBadge, StatusBadge, useDescribe } from "../components/ui";

const ORDER = ["running", "paused", "queued", "draft", "completed", "stopped"];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const experiments = await listExperiments(session.shop);
  return {
    experiments: experiments
      .map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        outcome: e.outcome,
        risk: e.risk,
        pageType: e.pageType,
        segment: e.segment as SegmentRule,
        startedAt: e.startedAt?.toISOString() ?? null,
      }))
      .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
  };
};

export default function Experiments() {
  const { experiments } = useLoaderData<typeof loader>();
  const t = useT();
  const locale = useLocale();
  const describe = useDescribe();
  return (
    <s-page heading={t("exp.list.title")} inlineSize="large">
      <s-button slot="primary-action" variant="primary" href="/app/experiments/new">
        {t("exp.new")}
      </s-button>
      <s-section>
        {experiments.length ? (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">{t("exp.col.name")}</s-table-header>
              <s-table-header>{t("exp.col.page")}</s-table-header>
              <s-table-header>{t("exp.col.segment")}</s-table-header>
              <s-table-header listSlot="secondary">{t("exp.col.status")}</s-table-header>
              <s-table-header>{t("exp.col.risk")}</s-table-header>
              <s-table-header>{t("exp.col.started")}</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {experiments.map((e) => (
                <s-table-row key={e.id}>
                  <s-table-cell>
                    <s-link href={`/app/experiments/${e.id}`}>{e.name}</s-link>
                  </s-table-cell>
                  <s-table-cell>{describe.page(e.pageType)}</s-table-cell>
                  <s-table-cell>{describe.segment(e.segment)}</s-table-cell>
                  <s-table-cell>
                    <StatusBadge status={e.status} />
                  </s-table-cell>
                  <s-table-cell>
                    <RiskBadge risk={e.risk} />
                  </s-table-cell>
                  <s-table-cell>{formatDate(locale, e.startedAt)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        ) : (
          <s-paragraph>{t("exp.list.empty")}</s-paragraph>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
