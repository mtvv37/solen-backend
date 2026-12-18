// Server configuration check, run once at boot. Without it, a missing Shopify credential stops the
// server with a library error that does not say which variable to set, or where.

type Env = Record<string, string | undefined>;

const blank = (value: string | undefined) => !value || !value.trim();

/** Names of the required variables that are missing or blank. */
export function missingServerEnv(env: Env): string[] {
  const missing: string[] = [];
  for (const key of ["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET", "SCOPES", "DATABASE_URL"]) {
    if (blank(env[key])) missing.push(key);
  }
  if (blank(env.SHOPIFY_APP_URL) && blank(env.RENDER_EXTERNAL_URL)) missing.push("SHOPIFY_APP_URL");
  return missing;
}

/** Throws one readable error listing every missing variable and where to set it. */
export function assertServerEnv(env: Env): void {
  const missing = missingServerEnv(env);
  if (!missing.length) return;
  const lines = [
    `[solen] Missing environment variable(s): ${missing.join(", ")}.`,
    "SHOPIFY_API_KEY is the app's Client ID and SHOPIFY_API_SECRET its Client secret (Dev Dashboard > the app > Settings).",
    "On Render: solen-shopify > Environment, fill them in, then \"Save, rebuild, and deploy\".",
    "Locally, `shopify app dev` sets the Shopify variables; DATABASE_URL comes from .env.",
  ];
  throw new Error(lines.join("\n"));
}
