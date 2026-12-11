import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://unused@127.0.0.1:1/unused",
      SHOPIFY_API_SECRET: "test-secret-for-preview-tokens",
    },
    // Database suites share one schema: run files one after the other.
    fileParallelism: false,
    testTimeout: 30000,
  },
});
