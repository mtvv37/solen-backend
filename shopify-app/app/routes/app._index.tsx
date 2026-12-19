import { useEffect, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { appUrl, authenticate } from "../shopify.server";
import { formatDateTime, formatNumber, formatPercent, useLocale, useT, type MessageKey } from "../i18n";
import { findLeaks, summarize } from "../lib/insights";
import { recipesForStep } from "../lib/recipes";
import { recentAudit } from "../services/audit.server";
import { evaluateShop } from "../services/evaluate.server";
import { funnelRows } from "../services/insights.server";
import { publishRuntimeConfig } from "../services/publish.server";
import { connectPixel, getShop } from "../services/shops.server";
import { flag, Stat } from "../components/ui";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const shopId = session.shop;
  // Lazy evaluation: guardrails and autonomy also run when the merchant opens the app.
  await evaluateShop(shopId, { admin }).catch((err) => console.error("[solen] evaluate", err));
  const shop = await getShop(shopId);
  const [week, month, running, pending, activity] = await Promise.all([
    funnelRows(shopId, 7),
    funnelRows(shopId, 28),
    db.experiment.count({ where: { shopId, status: "running" } }),
    db.rollout.count({ where: { shopId, status: "pending" } }),
    recentAudit(shopId, 8),
  ]);
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  return {
    shop: { id: shop.id, paused: shop.paused, pixel: Boolean(shop.pixelId), autonomy: shop.autonomy, publishError: shop.publishError, lastEventAt: shop.lastEventAt?.toISOString() ?? null },
    stats: summarize(week),
    leaks: findLeaks(month).slice(0, 3),
    running,
    pending,
    activity: activity.map((a) => ({ id: a.id, at: a.at.toISOString(), actor: a.actor, action: a.action })),
    embedUrl: `https://${shopId}/admin/themes/current/editor?context=apps&activateAppId=${apiKey}/solen`,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const intent = String((await request.formData()).get("intent"));
  const shop = await getShop(session.shop);
  if (intent === "connect_pixel") {
    const r = await connectPixel(admin, shop, appUrl);
    return r.ok ? { ok: true } : { error: r.error };
  }
  if (intent === "publish") {
    const r = await publishRuntimeConfig(admin, shop.id);
    return r.ok ? { ok: true } : { error: r.error };
  }
  return { error: "unknown_intent" };
};

/** App Bridge's extension status: look for the "solen" embed block in an active state. */
function embedActive(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(embedActive);
  const o = node as Record<string, unknown>;
  if (o.handle === "solen" && o.status === "active") return true;
  return Object.values(o).some((v) => typeof v === "object" && embedActive(v));
}

function EmbedStatus() {
  const shopify = useAppBridge();
  const t = useT();
  const [state, setState] = useState<"checking" | "on" | "off" | "unavailable">("checking");
  useEffect(() => {
    let live = true;
    const api = (shopify as unknown as { app?: { extensions?: () => Promise<unknown> } }).app;
    const load = api?.extensions ? api.extensions() : Promise.reject(new Error("unavailable"));
    load.then((exts) => live && setState(embedActive(exts) ? "on" : "off")).catch(() => live && setState("unavailable"));
    return () => {
      live = false;
    };
  }, [shopify]);
  if (state === "unavailable") return null;
  if (state === "checking") return <s-badge>{t("home.setup.embed.unknown")}</s-badge>;
  return <s-badge tone={state === "on" ? "success" : "warning"}>{t(state === "on" ? "home.setup.embed.on" : "home.setup.embed.off")}</s-badge>;
}

export default function Home() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const t = useT();
  const locale = useLocale();
  const busy = fetcher.state !== "idle";
  const submit = (intent: string) => fetcher.submit({ intent }, { method: "POST" });
  const { stats } = data;

  return (
    <s-page heading={t("home.title")}>
      <s-button slot="primary-action" href="/app/experiments/new">
        {t("exp.new")}
      </s-button>
      {data.shop.paused ? <s-banner tone="warning">{t("home.paused")}</s-banner> : null}
      {data.shop.publishError ? (
        <s-banner tone="critical">
          {t("home.publishError", { error: data.shop.publishError })}{" "}
          <s-button variant="tertiary" onClick={() => submit("publish")} {...flag("loading", busy)}>
            {t("home.publish.retry")}
          </s-button>
        </s-banner>
      ) : null}
      {fetcher.data && "error" in fetcher.data && fetcher.data.error ? <s-banner tone="critical">{t("common.error", { message: String(fetcher.data.error) })}</s-banner> : null}

      <s-section heading={t("home.setup")}>
        <s-stack direction="block" gap="base">
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-stack direction="block" gap="small-200">
              <s-text type="strong">1. {t("home.setup.embed")}</s-text>
              <s-text color="subdued">{t("home.setup.embed.help")}</s-text>
            </s-stack>
            <s-stack direction="inline" gap="base" alignItems="center">
              <EmbedStatus />
              <s-button href={data.embedUrl} target="_blank">
                {t("home.setup.embed.open")}
              </s-button>
            </s-stack>
          </s-stack>
          <s-divider />
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-stack direction="block" gap="small-200">
              <s-text type="strong">2. {t("home.setup.pixel")}</s-text>
              <s-text color="subdued">{t("home.setup.pixel.help")}</s-text>
              <s-text tone={data.shop.lastEventAt ? "success" : "caution"}>
                {data.shop.lastEventAt ? t("home.setup.events.last", { at: formatDateTime(locale, data.shop.lastEventAt) }) : t("home.setup.events.none")}
              </s-text>
            </s-stack>
            <s-stack direction="inline" gap="base" alignItems="center">
              <s-badge tone={data.shop.pixel ? "success" : "warning"}>{t(data.shop.pixel ? "home.setup.pixel.on" : "home.setup.pixel.off")}</s-badge>
              {data.shop.pixel ? null : (
                <s-button onClick={() => submit("connect_pixel")} {...flag("loading", busy)}>
                  {t("home.setup.pixel.retry")}
                </s-button>
              )}
            </s-stack>
          </s-stack>
          <s-divider />
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-stack direction="block" gap="small-200">
              <s-text type="strong">3. {t("home.setup.autonomy")}</s-text>
              <s-text color="subdued">{t("home.setup.autonomy.current", { level: t(`autonomy.${data.shop.autonomy}` as MessageKey) })}</s-text>
            </s-stack>
            <s-button href="/app/settings">{t("nav.settings")}</s-button>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section heading={t("home.numbers")}>
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(160px, 1fr))" gap="base">
          <Stat label={t("home.visitors")} value={formatNumber(locale, stats.visitors)} />
          <Stat label={t("home.conversion")} value={formatPercent(locale, stats.rates.overall, 2)} />
          <Stat label={t("home.cartRate")} value={formatPercent(locale, stats.rates.cart)} />
          <Stat label={t("home.runningTests")} value={data.running} />
          <Stat label={t("home.pendingRollouts")} value={data.pending} />
        </s-grid>
      </s-section>

      <s-section heading={t("home.leaks")}>
        {data.leaks.length ? (
          <s-stack direction="block" gap="base">
            {data.leaks.map((leak) => {
              const segment = t(`${leak.dimension === "visitorType" ? "visitor" : leak.dimension}.${leak.value}` as MessageKey);
              const recipeKey = recipesForStep(leak.step)[0]?.key ?? "";
              const param = leak.dimension === "visitorType" ? "visitor" : leak.dimension;
              const text = t("insights.leak", {
                segment,
                rate: formatPercent(locale, leak.rate),
                step: t(`step.${leak.step}` as MessageKey),
                other: formatPercent(locale, leak.otherRate),
                lost: formatNumber(locale, leak.lost),
              });
              const href = `/app/experiments/new?recipe=${recipeKey}&${param}=${encodeURIComponent(leak.value)}&observation=${encodeURIComponent(text)}`;
              return (
                <s-stack key={`${leak.dimension}-${leak.value}-${leak.step}`} direction="inline" gap="base" alignItems="center" justifyContent="space-between">
                  <s-paragraph>{text}</s-paragraph>
                  <s-button href={href}>{t("insights.leak.test")}</s-button>
                </s-stack>
              );
            })}
          </s-stack>
        ) : (
          <s-paragraph>
            <s-text color="subdued">{t("home.leaks.empty")}</s-text>
          </s-paragraph>
        )}
      </s-section>

      <s-section slot="aside" heading={t("home.activity")}>
        {data.activity.length ? (
          <s-stack direction="block" gap="small-200">
            {data.activity.map((a) => (
              <s-stack key={a.id} direction="block" gap="small-400">
                <s-text>{t(`audit.${a.action}` as MessageKey)}</s-text>
                <s-text color="subdued">
                  {t(`actor.${a.actor}` as MessageKey)} · {formatDateTime(locale, a.at)}
                </s-text>
              </s-stack>
            ))}
          </s-stack>
        ) : (
          <s-text color="subdued">{t("home.activity.empty")}</s-text>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
