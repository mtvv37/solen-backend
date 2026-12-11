import { useEffect, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { useT, type MessageKey } from "../i18n";
import { billingEnabled, planSelectionUrl } from "../services/billing.server";
import { publishRuntimeConfig } from "../services/publish.server";
import { AUTONOMY_LEVELS } from "../lib/autonomy";
import { getShop, setPaused, updateSettings, validateSettings } from "../services/shops.server";
import { flag, NumberField, Select, TextField } from "../components/ui";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await getShop(session.shop);
  return {
    settings: {
      autonomy: shop.autonomy,
      confidence: shop.confidence,
      minVisitors: shop.minVisitors,
      minConversions: shop.minConversions,
      minDays: shop.minDays,
      maxDays: shop.maxDays,
      holdbackPercent: shop.holdbackPercent,
      protectedSelectors: shop.protectedSelectors.join("\n"),
      retentionDays: shop.retentionDays,
    },
    paused: shop.paused,
    billing: billingEnabled() ? planSelectionUrl(session.shop, process.env.SHOPIFY_APP_HANDLE || "solen") : null,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent"));
  if (intent === "pause" || intent === "resume") {
    await setPaused(session.shop, intent === "pause");
    const pub = await publishRuntimeConfig(admin, session.shop);
    return pub.ok ? { ok: true, intent } : { message: pub.error };
  }
  if (intent === "save") {
    let raw: Record<string, unknown> = {};
    try {
      raw = JSON.parse(String(form.get("payload") || "{}"));
    } catch {
      return { errors: { autonomy: "invalid" } };
    }
    const parsed = validateSettings(raw);
    if (!parsed.ok) return { errors: parsed.errors };
    await updateSettings(session.shop, parsed.value);
    return { ok: true, intent };
  }
  return { message: "unknown_intent" };
};

export default function Settings() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const t = useT();
  const [s, setS] = useState(data.settings);
  const set = (patch: Partial<typeof s>) => setS((prev) => ({ ...prev, ...patch }));
  const busy = fetcher.state !== "idle";
  const errors = fetcher.data && "errors" in fetcher.data ? (fetcher.data.errors as Record<string, string>) : null;
  const err = (k: string) => (errors?.[k] ? t("form.error.invalid") : undefined);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data && "ok" in fetcher.data && fetcher.data.intent === "save") shopify.toast.show(t("settings.saved"));
  }, [fetcher.state, fetcher.data, shopify, t]);

  return (
    <s-page heading={t("settings.title")}>
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => fetcher.submit({ intent: "save", payload: JSON.stringify(s) }, { method: "POST" })}
        {...flag("loading", busy)}
      >
        {t("common.save")}
      </s-button>
      {fetcher.data && "message" in fetcher.data && fetcher.data.message ? <s-banner tone="critical">{t("common.error", { message: String(fetcher.data.message) })}</s-banner> : null}
      {errors ? <s-banner tone="critical">{t("form.errors")}</s-banner> : null}

      <s-section heading={t("settings.autonomy")}>
        <s-stack direction="block" gap="base">
          <s-text color="subdued">{t("settings.autonomy.help")}</s-text>
          <Select
            label={t("settings.autonomy")}
            value={s.autonomy}
            onValue={(autonomy) => set({ autonomy })}
            options={AUTONOMY_LEVELS.map((a) => ({ value: a, label: t(`autonomy.${a}` as MessageKey) }))}
          />
          <s-unordered-list>
            {AUTONOMY_LEVELS.map((a) => (
              <s-list-item key={a}>
                <s-text type="strong">{t(`autonomy.${a}` as MessageKey)}</s-text> : {t(`autonomy.${a}.help` as MessageKey)}
              </s-list-item>
            ))}
          </s-unordered-list>
        </s-stack>
      </s-section>

      <s-section heading={t("settings.thresholds")}>
        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
          <Select
            label={t("settings.confidence")}
            value={String(s.confidence)}
            error={err("confidence")}
            onValue={(v) => set({ confidence: Number(v) })}
            options={[0.9, 0.95, 0.99].map((c) => ({ value: String(c), label: `${Math.round(c * 100)} %` }))}
          />
          <NumberField label={t("settings.holdback")} min={0} max={20} value={s.holdbackPercent} error={err("holdbackPercent")} onValue={(holdbackPercent) => set({ holdbackPercent })} />
          <NumberField label={t("settings.minVisitors")} min={100} max={100000} value={s.minVisitors} error={err("minVisitors")} onValue={(minVisitors) => set({ minVisitors })} />
          <NumberField label={t("settings.minConversions")} min={5} max={10000} value={s.minConversions} error={err("minConversions")} onValue={(minConversions) => set({ minConversions })} />
          <NumberField label={t("settings.minDays")} min={7} max={60} value={s.minDays} error={err("minDays")} onValue={(minDays) => set({ minDays })} />
          <NumberField label={t("settings.maxDays")} min={14} max={120} value={s.maxDays} error={err("maxDays")} onValue={(maxDays) => set({ maxDays })} />
        </s-grid>
      </s-section>

      <s-section heading={t("settings.protected")}>
        <s-stack direction="block" gap="base">
          <TextField multiline rows={4} label={t("settings.protected")} details={t("settings.protected.help")} value={s.protectedSelectors} error={err("protectedSelectors")} onValue={(protectedSelectors) => set({ protectedSelectors })} />
          <NumberField label={t("settings.retention")} min={30} max={365} value={s.retentionDays} error={err("retentionDays")} onValue={(retentionDays) => set({ retentionDays })} />
        </s-stack>
      </s-section>

      <s-section heading={t("settings.kill")}>
        <s-stack direction="block" gap="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-badge tone={data.paused ? "critical" : "success"}>{t(data.paused ? "settings.kill.state.on" : "settings.kill.state.off")}</s-badge>
            <s-text color="subdued">{t("settings.kill.help")}</s-text>
          </s-stack>
          <s-button tone={data.paused ? "auto" : "critical"} onClick={() => fetcher.submit({ intent: data.paused ? "resume" : "pause" }, { method: "POST" })} {...flag("loading", busy)}>
            {t(data.paused ? "settings.kill.off" : "settings.kill.on")}
          </s-button>
        </s-stack>
      </s-section>

      <s-section heading={t("settings.billing")}>
        {data.billing ? (
          <s-button href={data.billing} target="_top">
            {t("settings.billing.change")}
          </s-button>
        ) : (
          <s-text color="subdued">{t("settings.billing.free")}</s-text>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
