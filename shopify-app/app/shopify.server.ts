import "@shopify/shopify-app-react-router/adapters/node";
import { ApiVersion, AppDistribution, shopifyApp } from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma from "./db.server";
import { assertServerEnv } from "./env.server";
import { setUpShop } from "./services/install.server";

assertServerEnv(process.env);

// Public URL of the app. On Render, RENDER_EXTERNAL_URL is the service's own URL, so
// SHOPIFY_APP_URL only needs setting elsewhere, or for a custom domain.
export const appUrl = process.env.SHOPIFY_APP_URL || process.env.RENDER_EXTERNAL_URL || "";

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  apiVersion: ApiVersion.October26,
  scopes: process.env.SCOPES?.split(","),
  appUrl,
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(prisma),
  distribution: AppDistribution.AppStore,
  future: {
    expiringOfflineAccessTokens: true,
  },
  hooks: {
    // Install, reinstall and token refresh: create the shop record, connect the pixel,
    // publish the runtime config. Idempotent, and never blocks the merchant's login.
    afterAuth: async ({ session, admin }) => {
      try {
        const res = await setUpShop(session.shop, admin, appUrl);
        if (res.errors.length) console.warn(`[solen] setup ${session.shop}: ${res.errors.join(" | ")}`);
      } catch (err) {
        console.error(`[solen] setup failed for ${session.shop}`, err);
      }
    },
  },
  ...(process.env.SHOP_CUSTOM_DOMAIN ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] } : {}),
});

export default shopify;
export const apiVersion = ApiVersion.October26;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;
