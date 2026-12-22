# Solen for Shopify

An embedded Shopify app that measures what converts on a store, runs guarded A/B tests on visitor
segments, and rolls winning changes out to the whole site, under the merchant's approval or on
autopilot. Product and governance notes: [`../docs/SHOPIFY_APP.md`](../docs/SHOPIFY_APP.md).
How to launch it on the Shopify App Store: [`../docs/SHOPIFY_LAUNCH.md`](../docs/SHOPIFY_LAUNCH.md).

Built on Shopify's official React Router template (October 2026): React Router 7,
`@shopify/shopify-app-react-router` 3, Polaris web components, App Bridge, Prisma, Admin GraphQL API
`2026-10`.

## What is inside

| Path | What it does |
|---|---|
| `extensions/solen-pixel/` | Web pixel (strict sandbox, analytics consent only). Sends anonymous funnel events and experiment exposures to `POST /collect`. |
| `extensions/solen-theme/` | Theme app extension: one app embed, `blocks/solen.liquid`, that inlines the storefront runtime (12.7 KB minified, 5.3 KB gzipped, 2 to 4 ms per page) plus the preview script asset. **Generated** by `runtime/build.mjs`. |
| `runtime/` | Storefront runtime source: consent check, first-party visitor id, deterministic assignment, safe DOM changes with undo, anti-flicker, exposure events. |
| `app/shared/` | Code shared by the runtime and the server: hashing, segments, the five allowed operations and the risk classifier, the runtime config format. |
| `app/lib/` | Pure logic: Bayesian statistics, decision rules, funnel insights, recipes, form validation. |
| `app/services/` | Server: event ingestion, experiment lifecycle, evaluation loop (guardrails and autonomy), metafield publishing, pixel setup, preview tokens, billing. |
| `app/routes/` | Admin pages (FR/EN), `POST /collect`, `GET /proxy/preview` (app proxy), `POST /jobs/evaluate`, webhooks, `GET /health`. |
| `prisma/` | PostgreSQL schema and migrations. |
| `test/` | Vitest suites: shared core, runtime (happy-dom), pixel, statistics, app logic, server against PostgreSQL. |
| `scripts/storefront-e2e.mjs` | Real-browser check of the built runtime in Chromium. |

## How it works

1. **Install.** OAuth through Shopify's managed install. The `afterAuth` hook creates the shop record and a
   public write key, creates the web pixel (`webPixelCreate`), and publishes the runtime config to the
   app-data metafield `solen.runtime` on the app installation.
2. **Observe.** The merchant turns on the app embed from a deep link. The pixel sends page views, product
   views, add to cart, checkout started and checkout completed, only after analytics consent.
3. **Test.** The merchant (or a leak found in "What converts") creates a test: a page type, a segment
   (device, new or returning, traffic source, country), a share of traffic, one or two versions made of
   allowed operations (replace text, insert a line, hide, restyle, move). Every change is classified:
   prices, promotions, claims, checkout, legal text, branding and the purchase path are **sensitive** and
   always need an explicit human approval.
4. **Measure.** The runtime assigns each visitor to an arm (sticky, by hash), applies the arm, and publishes
   an exposure only when the targeted element is on the page. Conversions count only after exposure.
5. **Decide.** Every hour inside the server, and on every visit to the app home, the decision rules run:
   minimum days, visitors and conversions, Bayesian probability to beat the original, expected loss,
   sample ratio mismatch, and always-valid evidence (mSPRT) so that checking every hour does not create
   false winners or false alarms (`docs/TRAFFIC_THRESHOLD.md`). Harmful versions are stopped at every
   autonomy level.
6. **Ship.** A winner becomes a rollout to every visitor with a holdback (5% by default) that keeps
   measuring; a rollout that starts hurting is reverted. In `autopilot`, standard winners ship on their own.

Autonomy levels: `validation` (default: every launch and rollout needs a click), `auto_test` (queued
standard tests start on their own, one per page type), `autopilot` (plus automatic rollouts of standard
winners). A kill switch in Settings removes every change from the store at once.

## Develop

Requirements: Node 22.12+, a Shopify Partner account with a development store, the Shopify CLI
(`npm i -g @shopify/cli`), and PostgreSQL (`docker compose up -d` starts one).

```bash
cp .env.example .env          # set DATABASE_URL, CRON_SECRET
npm install
npm run setup                 # prisma generate + migrate deploy
npm run config:link           # links shopify.app.toml to your app in the Dev Dashboard
npm run dev                   # builds the runtime, then `shopify app dev` (tunnel, install on the dev store)
```

Then in the app: open Home, click "Open the theme editor" to turn the Solen embed on, save the theme,
browse the store, create a test, use Preview.

## Checks

```bash
npm run lint && npm run typecheck
npm run lint:liquid                   # Shopify theme-check on the extension
TEST_DATABASE_URL=postgresql://solen:solen@localhost:5432/solen_test npm test
npm run test:storefront               # optional: needs `playwright` and Chromium
npm run build
```

The database suites run only with `TEST_DATABASE_URL`, and refuse a database whose name does not end in
`_test` (they truncate tables). CI runs all of this: `.github/workflows/shopify-app.yml`.

## Deploy

Step by step, in French: [`../docs/SHOPIFY_LAUNCH.md`](../docs/SHOPIFY_LAUNCH.md), step 1.

1. **Render, from the Blueprint** (`render.yaml` at the repository root): Render > New > Blueprint, pick the
   repository and branch. It creates the web service (this Docker image, Frankfurt) and its PostgreSQL
   database, asks for `SHOPIFY_API_KEY` and `SHOPIFY_API_SECRET`, and generates `CRON_SECRET`. The app uses
   the service's own URL (`RENDER_EXTERNAL_URL`) unless `SHOPIFY_APP_URL` is set.
   Elsewhere (Fly.io, Google Cloud Run, any Docker host): the same image with `SHOPIFY_API_KEY`,
   `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL`, `SCOPES=write_pixels,read_customer_events,write_app_proxy`, `DATABASE_URL`,
   optionally `CRON_SECRET`, `SOLEN_BILLING=managed`, `SHOPIFY_APP_HANDLE`.
2. Point the app at it and push a version:
   ```bash
   npm run app:configure -- --url https://<service>.onrender.com --client-id <Client ID>
   npm run deploy                # builds the runtime, pushes the config and both extensions
   ```
   `app:configure` sets `client_id`, `application_url`, `[auth] redirect_urls` and `[app_proxy] url`, and
   refuses to write if the file lost its scopes, webhooks or app proxy.

The image runs `prisma migrate deploy` on start. The server evaluates every shop each hour on its own
(`SOLEN_EVALUATE_EVERY_MINUTES`, `0` turns it off); `POST /jobs/evaluate` with
`Authorization: Bearer $CRON_SECRET` runs it on demand. Concurrent runs (several instances, a merchant
opening the app) decide once: status changes are compare-and-set, and test starts and config publishes
take a per-shop lock (`app/services/lock.server.ts`).

Keep `npm run dev` on a separate development app: with `automatically_update_urls_on_dev`, it points the
linked app's URLs at a temporary tunnel.

## Limits worth knowing

- Changes are applied in the browser by the runtime. Rolled-out changes keep being applied until the
  merchant edits the theme and marks the rollout "made permanent".
- Selectors differ between themes. Recipes target Online Store 2.0 conventions (Dawn family); always check
  a test in Preview before launching it.
- Visitors who refuse analytics cookies see the original store and are never counted.
- `POST /collect` rate limiting and caches are in memory: fine on one instance, use a shared store
  behind several.
- Revenue is summed in each order's currency: indicative only on multi-currency stores. Decisions use
  conversion rates.
