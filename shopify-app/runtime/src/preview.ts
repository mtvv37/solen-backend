// Merchant preview, loaded as a theme asset only when the page URL or the browsing session
// carries a signed ?solen_preview token. Nothing is tracked in preview mode.

import type { Op } from "../../app/shared/ops";
import { appliesToPage } from "../../app/shared/runtime-config";
import { pageTypeFromTemplate, type PageType } from "../../app/shared/segments";
import { Applier } from "./apply";
import { readPageData, previewToken } from "./runtime";

interface PreviewResponse {
  ok: boolean;
  name?: string;
  arm?: string;
  pg?: PageType;
  path?: string;
  ops?: Op[];
}

const fr = (document.documentElement.lang || "").toLowerCase().startsWith("fr");

function showBadge(text: string): void {
  const id = "solen-preview-badge";
  document.getElementById(id)?.remove();
  const box = document.createElement("div");
  box.id = id;
  box.setAttribute(
    "style",
    "position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:min(420px,calc(100vw - 24px));padding:10px 12px;border-radius:10px;background:#0b1f14;color:#eef5f0;font:13px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)",
  );
  box.textContent = text;
  const exit = document.createElement("a");
  const url = new URL(location.href);
  url.searchParams.set("solen_preview", "off");
  exit.href = url.toString();
  exit.textContent = fr ? "Quitter l'aperçu" : "Exit preview";
  exit.setAttribute("style", "color:#7ef0a5;margin-left:8px;text-decoration:underline");
  box.appendChild(exit);
  document.body.appendChild(box);
}

export async function runPreview(): Promise<void> {
  const token = previewToken();
  const data = readPageData();
  if (!token || !data) return;
  const page = { type: pageTypeFromTemplate(data.t), path: location.pathname };
  const root = (data.r || "/").replace(/\/$/, "");
  let res: PreviewResponse | null = null;
  try {
    const r = await fetch(`${root}/apps/solen/preview?token=${encodeURIComponent(token)}`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    res = (await r.json()) as PreviewResponse;
  } catch {
    res = null;
  }
  const ops = res?.ok ? res.ops || [] : [];
  const applies = Boolean(res?.ok && res.pg && appliesToPage({ pg: res.pg, path: res.path }, page));
  const applier = new Applier();
  if (applies) {
    applier.add("preview", ops);
    applier.start();
  }
  const render = () => {
    if (!res?.ok) {
      showBadge(fr ? "Solen : aperçu expiré ou introuvable." : "Solen: preview expired or not found.");
      return;
    }
    const head = `Solen · ${res.name} · ${res.arm}.`;
    if (!applies) {
      showBadge(`${head} ${fr ? "Ce test ne s'applique pas à cette page." : "This test does not apply to this page."}`);
      return;
    }
    const found = applier.matchedOps("preview");
    showBadge(`${head} ${found}/${ops.length} ${fr ? "modifications appliquées." : "changes applied."}`);
  };
  const ready = () => {
    applier.run();
    render();
    setTimeout(render, 1500);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true });
  else ready();
}

void runPreview().catch(() => undefined);
