// Runs after every successful auth (install, reinstall, token refresh): idempotent setup.

import type { AdminLike } from "./admin-api.server";
import { publishRuntimeConfig } from "./publish.server";
import { connectPixel, ensureShop } from "./shops.server";

export async function setUpShop(shop: string, admin: AdminLike, appUrl: string): Promise<{ pixel: boolean; published: boolean; errors: string[] }> {
  const errors: string[] = [];
  const record = await ensureShop(shop);
  let pixel = false;
  try {
    const r = await connectPixel(admin, record, appUrl);
    pixel = r.ok;
    if (!r.ok) errors.push(`pixel: ${r.error}`);
  } catch (err) {
    errors.push(`pixel: ${err instanceof Error ? err.message : String(err)}`);
  }
  // Always publish, even empty: the theme embed only renders when the metafield exists,
  // and preview links need it.
  const pub = await publishRuntimeConfig(admin, shop);
  if (!pub.ok) errors.push(`publish: ${pub.error}`);
  return { pixel, published: pub.ok, errors };
}
