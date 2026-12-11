import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";

import { authenticate } from "../shopify.server";
import { detectLocale, I18nProvider, translate } from "../i18n";
import { billingEnabled, hasActivePlan, planSelectionUrl } from "../services/billing.server";
import { getShop } from "../services/shops.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session, redirect } = await authenticate.admin(request);
  await getShop(session.shop);
  if (billingEnabled() && !(await hasActivePlan(admin))) {
    throw redirect(planSelectionUrl(session.shop, process.env.SHOPIFY_APP_HANDLE || "solen"), { target: "_top" });
  }
  // eslint-disable-next-line no-undef
  return { apiKey: process.env.SHOPIFY_API_KEY || "", locale: detectLocale(request) };
};

export default function App() {
  const { apiKey, locale } = useLoaderData<typeof loader>();
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  return (
    <AppProvider apiKey={apiKey}>
      <I18nProvider locale={locale}>
        <s-app-nav>
          <s-link href="/app">{t("nav.home")}</s-link>
          <s-link href="/app/insights">{t("nav.insights")}</s-link>
          <s-link href="/app/experiments">{t("nav.experiments")}</s-link>
          <s-link href="/app/rollouts">{t("nav.rollouts")}</s-link>
          <s-link href="/app/learnings">{t("nav.learnings")}</s-link>
          <s-link href="/app/settings">{t("nav.settings")}</s-link>
        </s-app-nav>
        <Outlet />
      </I18nProvider>
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
