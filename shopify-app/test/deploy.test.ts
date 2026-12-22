import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { configureToml, normalizeAppUrl } from "../scripts/configure-app.mjs";
import { assertServerEnv, missingServerEnv } from "../app/env.server";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const repoDir = fileURLToPath(new URL("../..", import.meta.url));
const toml = readFileSync(`${appDir}shopify.app.toml`, "utf8");
const URL_ = "https://solen-shopify.onrender.com";

describe("deployment", () => {
  it("points shopify.app.toml at the deployed app, and only there", () => {
    const { text, missing } = configureToml(toml, { url: `${URL_}/`, clientId: "0123456789abcdef0123456789abcdef" });
    expect(missing).toEqual([]);
    expect(text).toContain(`client_id = "0123456789abcdef0123456789abcdef"`);
    expect(text).toContain(`application_url = "${URL_}"`);
    expect(text).toContain(`redirect_urls = ["${URL_}/auth/callback"]`);
    expect(text).toContain(`url = "${URL_}/proxy"`);
    expect(text).not.toContain("example.com");
    // Nothing else moves: same lines, webhooks and scopes untouched.
    expect(text.split("\n")).toHaveLength(toml.split("\n").length);
    expect(text).toContain('scopes = "write_pixels,read_customer_events,write_app_proxy"');
    // Running it again with another URL works (a custom domain later on).
    const again = configureToml(text, { url: "https://app.withsolen.com" }).text;
    expect(again).toContain('application_url = "https://app.withsolen.com"');
    expect(again).toContain('url = "https://app.withsolen.com/proxy"');
  });

  it("accepts the multi-line redirect list the Shopify CLI writes", () => {
    const cli = toml.replace(
      /redirect_urls = \[.*\]/,
      'redirect_urls = [\n  "https://old.trycloudflare.com/auth/callback",\n  "https://old.trycloudflare.com/auth/shopify/callback"\n]',
    );
    expect(configureToml(cli, { url: URL_ }).text).toContain(`[auth]\nredirect_urls = ["${URL_}/auth/callback"]\n`);
  });

  it("refuses bad input and a file that lost what the app needs", () => {
    expect(() => normalizeAppUrl("http://solen-shopify.onrender.com")).toThrow("https://");
    expect(() => normalizeAppUrl("https://solen-shopify.onrender.com/app")).toThrow("without a path");
    expect(() => normalizeAppUrl("solen-shopify.onrender.com")).toThrow("Not a URL");
    expect(() => configureToml(toml, { clientId: "not a client id" })).toThrow("Client ID");
    const rewritten = toml.slice(0, toml.indexOf("[webhooks]"));
    expect(() => configureToml(rewritten, { url: URL_ })).toThrow("[app_proxy] section not found");
    expect(configureToml(rewritten, { clientId: "0123456789abcdef0123456789abcdef" }).missing).toEqual([
      "webhook app/uninstalled",
      "compliance webhooks",
      "[app_proxy] subpath solen",
    ]);
  });

  it("render.yaml matches the app: scopes, Dockerfile, health check, no secret in the file", () => {
    const blueprint = readFileSync(`${repoDir}render.yaml`, "utf8");
    const scopes = /^\s*scopes\s*=\s*"([^"]+)"/m.exec(toml)![1];
    expect(blueprint).toContain(`value: ${scopes}`);
    const dockerfile = /dockerfilePath:\s*(\S+)/.exec(blueprint)![1];
    expect(existsSync(`${repoDir}${dockerfile}`)).toBe(true);
    expect(blueprint).toMatch(/healthCheckPath: \/health\n/);
    for (const key of ["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET"]) expect(blueprint).toMatch(new RegExp(`key: ${key}\\n\\s+sync: false`));
  });
});

describe("server environment check", () => {
  const complete = {
    SHOPIFY_API_KEY: "client-id",
    SHOPIFY_API_SECRET: "client-secret",
    SCOPES: "write_pixels,read_customer_events,write_app_proxy",
    DATABASE_URL: "postgresql://localhost/solen",
    RENDER_EXTERNAL_URL: "https://solen-shopify.onrender.com",
  };

  it("accepts a complete Render environment, with or without SHOPIFY_APP_URL", () => {
    expect(missingServerEnv(complete)).toEqual([]);
    expect(missingServerEnv({ ...complete, RENDER_EXTERNAL_URL: undefined, SHOPIFY_APP_URL: "https://app.example.com" })).toEqual([]);
    expect(() => assertServerEnv(complete)).not.toThrow();
  });

  it("names every missing or blank variable and where to set it", () => {
    const env = { ...complete, SHOPIFY_API_KEY: "", SHOPIFY_API_SECRET: "  ", RENDER_EXTERNAL_URL: undefined };
    expect(missingServerEnv(env)).toEqual(["SHOPIFY_API_KEY", "SHOPIFY_API_SECRET", "SHOPIFY_APP_URL"]);
    expect(() => assertServerEnv(env)).toThrow(/SHOPIFY_API_KEY, SHOPIFY_API_SECRET, SHOPIFY_APP_URL[\s\S]*Render: solen-shopify > Environment/);
  });
});
