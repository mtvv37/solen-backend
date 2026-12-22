#!/usr/bin/env node
// Points shopify.app.toml at the deployed app, before `npm run deploy`:
//
//   npm run app:configure -- --url https://solen-shopify.onrender.com --client-id <Client ID>
//
// Sets application_url, the auth redirect URL and the app proxy URL (and client_id when given).
// Refuses to write when a section the app needs is missing: `shopify app config link` can
// rewrite the file, and an app without its webhooks or app proxy would deploy broken.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** https origin only: no path, query or credentials. */
export function normalizeAppUrl(input) {
  let url;
  try {
    url = new URL(String(input ?? "").trim());
  } catch {
    throw new Error(`Not a URL: ${input}`);
  }
  if (url.protocol !== "https:") throw new Error("The app URL must start with https://");
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("Give the app URL alone, without a path: https://solen-shopify.onrender.com");
  }
  return url.origin;
}

/** [start, end) of a top-level table such as [auth]: up to the next table header. */
function sectionBounds(text, name) {
  const header = new RegExp(`^\\[${name}\\]\\s*$`, "m").exec(text);
  if (!header) throw new Error(`[${name}] section not found`);
  const start = header.index + header[0].length;
  const next = /^\s*\[/m.exec(text.slice(start));
  return [start, next ? start + next.index : text.length];
}

function replaceOnce(text, pattern, replacement, what) {
  const count = (text.match(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`)) ?? []).length;
  if (count !== 1) throw new Error(`${what}: expected one, found ${count}`);
  return text.replace(pattern, replacement);
}

function replaceInSection(text, name, pattern, replacement, what) {
  const [start, end] = sectionBounds(text, name);
  return text.slice(0, start) + replaceOnce(text.slice(start, end), pattern, replacement, what) + text.slice(end);
}

/** What the app cannot run without. */
export const REQUIRED = [
  ["[access_scopes] write_pixels,read_customer_events,write_app_proxy", (t) => {
    const m = /^\s*scopes\s*=\s*"([^"]*)"\s*$/m.exec(t);
    const scopes = m ? m[1].split(",").map((s) => s.trim()) : [];
    return ["write_pixels", "read_customer_events", "write_app_proxy"].every((s) => scopes.includes(s));
  }],
  ["webhook app/uninstalled", (t) => t.includes('"app/uninstalled"')],
  ["compliance webhooks", (t) => ["customers/data_request", "customers/redact", "shop/redact"].every((topic) => t.includes(`"${topic}"`))],
  ["[app_proxy] subpath solen", (t) => /^\[app_proxy\]\s*$/m.test(t) && /^\s*subpath\s*=\s*"solen"\s*$/m.test(t)],
];

export function configureToml(text, { url, clientId } = {}) {
  let out = text;
  if (clientId !== undefined) {
    const id = String(clientId).trim();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw new Error("This does not look like a Client ID: copy it from the Dev Dashboard");
    out = replaceOnce(out, /^client_id\s*=\s*".*"\s*$/m, `client_id = "${id}"`, "client_id");
  }
  if (url !== undefined) {
    const base = normalizeAppUrl(url);
    out = replaceOnce(out, /^application_url\s*=\s*".*"\s*$/m, `application_url = "${base}"`, "application_url");
    out = replaceInSection(out, "auth", /^(\s*)redirect_urls\s*=\s*\[[^\]]*\]/m, `$1redirect_urls = ["${base}/auth/callback"]`, "[auth] redirect_urls");
    out = replaceInSection(out, "app_proxy", /^(\s*)url\s*=\s*".*"\s*$/m, `$1url = "${base}/proxy"`, "[app_proxy] url");
  }
  const missing = REQUIRED.filter(([, ok]) => !ok(out)).map(([what]) => what);
  return { text: out, missing };
}

function main() {
  const { values } = parseArgs({ options: { url: { type: "string" }, "client-id": { type: "string" }, file: { type: "string" } } });
  if (values.url === undefined && values["client-id"] === undefined) {
    console.error("Usage: npm run app:configure -- --url https://<your-app> [--client-id <Client ID>]");
    process.exit(1);
  }
  const file = values.file ?? resolve(dirname(fileURLToPath(import.meta.url)), "..", "shopify.app.toml");
  let result;
  try {
    result = configureToml(readFileSync(file, "utf8"), { url: values.url, clientId: values["client-id"] });
  } catch (err) {
    console.error(`Nothing written: ${err.message}.`);
    console.error("If `shopify app config link` rewrote the file: git checkout -- shopify.app.toml, then run this again with --client-id.");
    process.exit(1);
  }
  if (result.missing.length) {
    console.error(`Nothing written: shopify.app.toml lacks ${result.missing.join(", ")}.`);
    console.error("Restore it (git checkout -- shopify.app.toml), then run this again with --client-id.");
    process.exit(1);
  }
  writeFileSync(file, result.text);
  const show = (key) => result.text.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, "m"))?.[1] ?? "-";
  console.log(`${file} updated:`);
  console.log(`  client_id        ${show("client_id")}`);
  console.log(`  application_url  ${show("application_url")}`);
  console.log(`  redirect_urls    ${show("redirect_urls")}`);
  console.log(`  app proxy url    ${show("url")}`);
  console.log("Next: npm run deploy");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
