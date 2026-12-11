import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { formatNumber, formatPercent, useLocale, useT, type MessageKey } from "../i18n";
import { breakdown, findLeaks, summarize, type FunnelStats } from "../lib/insights";
import { recipesForStep } from "../lib/recipes";
import { daysToDetect } from "../lib/stats";
import { funnelRows, topProducts } from "../services/insights.server";

const PERIODS = [7, 30, 90];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const asked = Number(new URL(request.url).searchParams.get("days"));
  const days = PERIODS.includes(asked) ? asked : 30;
  const [rows, products] = await Promise.all([funnelRows(session.shop, days), topProducts(session.shop, days, 10)]);
  const total = summarize(rows);
  const perDay = total.visitors / days;
  const rate = total.rates.overall;
  return {
    days,
    total,
    byDevice: breakdown(rows, "device"),
    bySource: breakdown(rows, "source"),
    byVisitorType: breakdown(rows, "visitorType"),
    leaks: findLeaks(rows).slice(0, 6),
    products,
    signal: { perDay, rate, d10: daysToDetect(perDay, 2, rate, 0.1), d20: daysToDetect(perDay, 2, rate, 0.2) },
  };
};

function SegmentTable({ title, prefix, groups }: { title: string; prefix: string; groups: Array<{ value: string; stats: FunnelStats }> }) {
  const t = useT();
  const locale = useLocale();
  if (!groups.length) return null;
  const pct = (v: number) => formatPercent(locale, v);
  return (
    <s-section heading={title}>
      <s-table>
        <s-table-header-row>
          <s-table-header>{t("insights.col.segment")}</s-table-header>
          <s-table-header format="numeric">{t("common.visitors")}</s-table-header>
          <s-table-header format="numeric">{t("insights.col.toProduct")}</s-table-header>
          <s-table-header format="numeric">{t("insights.col.toCart")}</s-table-header>
          <s-table-header format="numeric">{t("insights.col.toCheckout")}</s-table-header>
          <s-table-header format="numeric">{t("insights.col.toOrder")}</s-table-header>
          <s-table-header format="numeric">{t("insights.col.overall")}</s-table-header>
        </s-table-header-row>
        <s-table-body>
          {groups.map((g) => (
            <s-table-row key={g.value}>
              <s-table-cell>{g.value === "unknown" ? "—" : t(`${prefix}.${g.value}` as MessageKey)}</s-table-cell>
              <s-table-cell>{formatNumber(locale, g.stats.visitors)}</s-table-cell>
              <s-table-cell>{pct(g.stats.rates.product)}</s-table-cell>
              <s-table-cell>{pct(g.stats.rates.cart)}</s-table-cell>
              <s-table-cell>{pct(g.stats.rates.checkout)}</s-table-cell>
              <s-table-cell>{pct(g.stats.rates.order)}</s-table-cell>
              <s-table-cell>{formatPercent(locale, g.stats.rates.overall, 2)}</s-table-cell>
            </s-table-row>
          ))}
        </s-table-body>
      </s-table>
    </s-section>
  );
}

export default function Insights() {
  const data = useLoaderData<typeof loader>();
  const t = useT();
  const locale = useLocale();
  const { total, signal } = data;
  let signalText: string;
  if (total.visitors === 0) signalText = t("insights.signal.none");
  else if (signal.d10 === null || signal.d20 === null) signalText = t("insights.signal.low");
  else {
    const base = t("insights.signal.text", {
      perDay: formatNumber(locale, signal.perDay),
      rate: formatPercent(locale, signal.rate, 2),
      d10: formatNumber(locale, signal.d10),
      d20: formatNumber(locale, signal.d20),
    });
    signalText = signal.d10 > 60 ? `${base} ${t("insights.signal.low")}` : base;
  }
  const steps: Array<[MessageKey, number]> = [
    ["insights.step.visitors", total.visitors],
    ["insights.step.product", total.productViewers],
    ["insights.step.cart", total.carts],
    ["insights.step.checkout", total.checkouts],
    ["insights.step.order", total.buyers],
  ];

  return (
    <s-page heading={t("insights.title")} inlineSize="large">
      <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
        <s-text color="subdued">{t("insights.note")}</s-text>
        <s-stack direction="inline" gap="small-200" alignItems="center">
          <s-text>{t("insights.period")}</s-text>
          {PERIODS.map((p) => (
            <s-button key={p} href={`/app/insights?days=${p}`} variant={p === data.days ? "primary" : "secondary"}>
              {t("common.days", { n: p })}
            </s-button>
          ))}
        </s-stack>
      </s-stack>

      <s-section heading={t("insights.funnel")}>
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(150px, 1fr))" gap="base">
          {steps.map(([key, value], i) => (
            <s-box key={key} padding="base" borderWidth="base" borderRadius="base">
              <s-stack direction="block" gap="small-200">
                <s-text color="subdued">{t(key)}</s-text>
                <s-heading>{formatNumber(locale, value)}</s-heading>
                {i > 0 ? <s-text color="subdued">{formatPercent(locale, steps[i - 1][1] ? value / steps[i - 1][1] : 0)}</s-text> : null}
              </s-stack>
            </s-box>
          ))}
        </s-grid>
      </s-section>

      <s-section heading={t("insights.leaks")}>
        {data.leaks.length ? (
          <s-stack direction="block" gap="base">
            {data.leaks.map((leak) => {
              const prefix = leak.dimension === "visitorType" ? "visitor" : leak.dimension;
              const text = t("insights.leak", {
                segment: t(`${prefix}.${leak.value}` as MessageKey),
                rate: formatPercent(locale, leak.rate),
                step: t(`step.${leak.step}` as MessageKey),
                other: formatPercent(locale, leak.otherRate),
                lost: formatNumber(locale, leak.lost),
              });
              const recipeKey = recipesForStep(leak.step)[0]?.key ?? "";
              return (
                <s-stack key={`${leak.dimension}-${leak.value}-${leak.step}`} direction="inline" gap="base" alignItems="center" justifyContent="space-between">
                  <s-paragraph>{text}</s-paragraph>
                  <s-button href={`/app/experiments/new?recipe=${recipeKey}&${prefix}=${encodeURIComponent(leak.value)}&observation=${encodeURIComponent(text)}`}>
                    {t("insights.leak.test")}
                  </s-button>
                </s-stack>
              );
            })}
          </s-stack>
        ) : (
          <s-text color="subdued">{t("home.leaks.empty")}</s-text>
        )}
      </s-section>

      <SegmentTable title={t("insights.by.device")} prefix="device" groups={data.byDevice} />
      <SegmentTable title={t("insights.by.source")} prefix="source" groups={data.bySource} />
      <SegmentTable title={t("insights.by.visitorType")} prefix="visitor" groups={data.byVisitorType} />

      {data.products.length ? (
        <s-section heading={t("insights.products")}>
          <s-table>
            <s-table-header-row>
              <s-table-header>{t("insights.col.product")}</s-table-header>
              <s-table-header format="numeric">{t("insights.col.views")}</s-table-header>
              <s-table-header format="numeric">{t("insights.col.carts")}</s-table-header>
              <s-table-header format="numeric">{t("insights.col.purchases")}</s-table-header>
              <s-table-header format="numeric">{t("insights.col.toCart")}</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.products.map((p) => (
                <s-table-row key={p.productId}>
                  <s-table-cell>{p.title}</s-table-cell>
                  <s-table-cell>{formatNumber(locale, p.views)}</s-table-cell>
                  <s-table-cell>{formatNumber(locale, p.carts)}</s-table-cell>
                  <s-table-cell>{formatNumber(locale, p.purchases)}</s-table-cell>
                  <s-table-cell>{formatPercent(locale, p.cartRate)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        </s-section>
      ) : null}

      <s-section heading={t("insights.signal")}>
        <s-paragraph>{signalText}</s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
