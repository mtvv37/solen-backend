import db from "../app/db.server";
import type { AdminLike } from "../app/services/admin-api.server";

export const hasDb = Boolean(process.env.TEST_DATABASE_URL);

export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "Allocation","VisitorDay","ProductDay","VisitorAlias","OrderSeen","AuditLog","Variant","Experiment","Rollout","Shop","Session" CASCADE',
  );
}

/** Fake Admin GraphQL client: records calls, answers like Shopify would. */
export function fakeAdmin(opts: { pixelExists?: boolean; activePlan?: boolean } = {}) {
  const calls: Array<{ query: string; variables?: Record<string, unknown> }> = [];
  const metafields: string[] = [];
  const admin: AdminLike = {
    graphql: async (query, options) => {
      calls.push({ query, variables: options?.variables });
      let data: unknown;
      if (query.includes("SolenWebPixel {")) {
        if (!opts.pixelExists) return { json: async () => ({ errors: [{ message: "No web pixel was found for this app." }] }) };
        data = { webPixel: { id: "gid://shopify/WebPixel/1", settings: "{}" } };
      } else if (query.includes("webPixelCreate")) {
        data = { webPixelCreate: { userErrors: [], webPixel: { id: "gid://shopify/WebPixel/1", settings: String(options?.variables && (options.variables.webPixel as { settings: string }).settings) } } };
      } else if (query.includes("webPixelUpdate")) {
        data = { webPixelUpdate: { userErrors: [], webPixel: { id: "gid://shopify/WebPixel/1", settings: "{}" } } };
      } else if (query.includes("SolenAppInstallation")) {
        data = { currentAppInstallation: { id: "gid://shopify/AppInstallation/42" } };
      } else if (query.includes("metafieldsSet")) {
        const mf = (options?.variables?.metafields as Array<{ value: string }>)[0];
        metafields.push(mf.value);
        data = { metafieldsSet: { metafields: [{ id: "gid://shopify/Metafield/1" }], userErrors: [] } };
      } else if (query.includes("SolenActivePlan")) {
        data = { currentAppInstallation: { activeSubscriptions: opts.activePlan ? [{ id: "1", name: "Pro", status: "ACTIVE" }] : [] } };
      } else {
        throw new Error(`unexpected query: ${query.slice(0, 80)}`);
      }
      return { json: async () => ({ data }) };
    },
  };
  return { admin, calls, metafields, lastConfig: () => JSON.parse(metafields[metafields.length - 1] ?? "null") };
}
