// Database suites run against TEST_DATABASE_URL, a disposable PostgreSQL database whose name
// must end with "_test" (the suites truncate tables). Without it they are skipped.
import { execSync } from "node:child_process";

export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!name.endsWith("_test")) throw new Error(`TEST_DATABASE_URL must point to a database ending in _test, got "${name}"`);
}

export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  assertTestDatabase(url);
  // Applies pending migrations only; never drops anything.
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
}
