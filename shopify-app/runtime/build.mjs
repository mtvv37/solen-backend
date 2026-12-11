// Bundles the storefront runtime and inlines it into the theme app embed block.
// Usage: node runtime/build.mjs   (also run by `npm run build` and `npm run deploy`)
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

// Budgets: the runtime ships inline on every storefront page, so it must stay tiny.
export const MAX_MINIFIED_BYTES = 14 * 1024;
export const MAX_GZIPPED_BYTES = 6 * 1024;

const TARGET = ["es2019", "safari15", "chrome80", "firefox78", "edge88"];

export async function bundleRuntime(entry = "src/index.ts") {
  const result = await build({
    entryPoints: [join(here, entry)],
    bundle: true,
    minify: true,
    format: "iife",
    target: TARGET,
    write: false,
    legalComments: "none",
    treeShaking: true,
  });
  const code = result.outputFiles[0].text.trim();
  if (code.includes("{% endraw %}") || code.includes("</script")) {
    throw new Error("Runtime bundle contains a sequence that would break the Liquid block.");
  }
  return code;
}

async function main() {
  const code = await bundleRuntime();
  const minified = Buffer.byteLength(code);
  const gzipped = gzipSync(code).length;
  if (minified > MAX_MINIFIED_BYTES || gzipped > MAX_GZIPPED_BYTES) {
    throw new Error(`Runtime over budget: ${minified} B minified (max ${MAX_MINIFIED_BYTES}), ${gzipped} B gzip (max ${MAX_GZIPPED_BYTES}).`);
  }
  const template = await readFile(join(here, "block.liquid"), "utf8");
  if (!template.includes("__SOLEN_RUNTIME__")) throw new Error("block.liquid lost its __SOLEN_RUNTIME__ placeholder.");
  const out = join(root, "extensions/solen-theme/blocks/solen.liquid");
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, template.replace("__SOLEN_RUNTIME__", () => code));
  console.log(`solen runtime: ${minified} B minified, ${gzipped} B gzip -> ${out.replace(root + "/", "")}`);

  // Preview code, loaded only when the merchant previews a variant.
  const preview = await bundleRuntime("src/preview.ts");
  const previewOut = join(root, "extensions/solen-theme/assets/solen-preview.js");
  await mkdir(dirname(previewOut), { recursive: true });
  await writeFile(previewOut, `${preview}\n`);
  console.log(`solen preview: ${Buffer.byteLength(preview)} B minified -> ${previewOut.replace(root + "/", "")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
