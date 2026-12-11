// Small UI helpers on top of Polaris web components.
// React 18 sets props on custom elements as attributes, so boolean attributes are only
// spread when true, and values are read back through native events.

import { useEffect, useRef, type ReactNode } from "react";
import { useT, type MessageKey } from "../i18n";
import type { Op } from "../shared/ops";
import type { SegmentRule } from "../shared/segments";

/** `{...flag("loading", busy)}`: never pass `false` to a custom element boolean attribute. */
export function flag(name: string, on: boolean | undefined): Record<string, true> {
  return on ? { [name]: true } : {};
}

/** Listens to `input` and `change` on a web component and hands the element to `handler`. */
export function useNativeEvents<T extends HTMLElement>(handler: (el: T) => void) {
  const ref = useRef<T>(null);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fn = () => latest.current(el);
    el.addEventListener("input", fn);
    el.addEventListener("change", fn);
    return () => {
      el.removeEventListener("input", fn);
      el.removeEventListener("change", fn);
    };
  }, []);
  return ref;
}

type ValueElement = HTMLElement & { value?: string };
type ValuesElement = HTMLElement & { values?: string[] };
type CheckedElement = HTMLElement & { checked?: boolean };

export function TextField(props: { label: string; value: string; onValue: (v: string) => void; details?: string; error?: string; multiline?: boolean; rows?: number; placeholder?: string }) {
  const ref = useNativeEvents<ValueElement>((el) => props.onValue(String(el.value ?? "")));
  const common = { label: props.label, value: props.value, details: props.details, error: props.error, placeholder: props.placeholder };
  return props.multiline ? <s-text-area ref={ref as never} {...common} rows={props.rows ?? 3} /> : <s-text-field ref={ref as never} {...common} />;
}

export function NumberField(props: { label: string; value: number; onValue: (v: number) => void; min?: number; max?: number; step?: number; details?: string; error?: string }) {
  const ref = useNativeEvents<ValueElement>((el) => props.onValue(Number(el.value ?? 0)));
  return <s-number-field ref={ref as never} label={props.label} value={String(props.value)} min={props.min} max={props.max} step={props.step} details={props.details} error={props.error} />;
}

export function Select(props: { label: string; value: string; onValue: (v: string) => void; options: Array<{ value: string; label: string }>; details?: string; error?: string }) {
  const ref = useNativeEvents<ValueElement>((el) => props.onValue(String(el.value ?? "")));
  return (
    <s-select ref={ref as never} label={props.label} value={props.value} details={props.details} error={props.error}>
      {props.options.map((o) => (
        <s-option key={o.value} value={o.value} {...flag("selected", o.value === props.value)}>
          {o.label}
        </s-option>
      ))}
    </s-select>
  );
}

export function MultiChoice(props: { label: string; values: string[]; onValues: (v: string[]) => void; options: Array<{ value: string; label: string }>; details?: string }) {
  const ref = useNativeEvents<ValuesElement>((el) => props.onValues(Array.isArray(el.values) ? el.values : []));
  return (
    <s-choice-list ref={ref as never} label={props.label} details={props.details} multiple>
      {props.options.map((o) => (
        <s-choice key={o.value} value={o.value} {...flag("selected", props.values.includes(o.value))}>
          {o.label}
        </s-choice>
      ))}
    </s-choice-list>
  );
}

export function Checkbox(props: { label: string; checked: boolean; onChecked: (v: boolean) => void; details?: string }) {
  const ref = useNativeEvents<CheckedElement>((el) => props.onChecked(Boolean(el.checked)));
  return <s-checkbox ref={ref as never} label={props.label} details={props.details} {...flag("checked", props.checked)} />;
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base">
      <s-stack direction="block" gap="small-200">
        <s-text color="subdued">{label}</s-text>
        <s-heading>{value}</s-heading>
      </s-stack>
    </s-box>
  );
}

const STATUS_TONE: Record<string, "neutral" | "info" | "success" | "caution" | "warning" | "critical"> = {
  draft: "neutral",
  queued: "info",
  running: "success",
  paused: "caution",
  completed: "info",
  stopped: "neutral",
  pending: "warning",
  active: "success",
  reverted: "neutral",
  finalized: "info",
};

export function StatusBadge({ status, rollout }: { status: string; rollout?: boolean }) {
  const t = useT();
  const key = (rollout ? `rstatus.${status}` : `status.${status}`) as MessageKey;
  return <s-badge tone={STATUS_TONE[status] ?? "neutral"}>{t(key)}</s-badge>;
}

export function RiskBadge({ risk }: { risk: string }) {
  const t = useT();
  return <s-badge tone={risk === "sensitive" ? "warning" : "neutral"}>{t(risk === "sensitive" ? "risk.sensitive" : "risk.standard")}</s-badge>;
}

export function ErrorBanner({ code, message }: { code?: string | null; message?: string | null }) {
  const t = useT();
  if (!code && !message) return null;
  const key = `error.${code}` as MessageKey;
  const text = code ? (t(key) === key ? t("common.error", { message: code }) : t(key)) : t("common.error", { message: message ?? "" });
  return <s-banner tone="critical">{text}</s-banner>;
}

export function useDescribe() {
  const t = useT();
  return {
    op(op: Op): string {
      const s = `“${op.s.length > 60 ? `${op.s.slice(0, 57)}…` : op.s}”`;
      switch (op.t) {
        case "text":
          return t("op.text", { s, v: op.v });
        case "insert":
          return t(`op.insert.${op.p}` as MessageKey, { s, v: op.v });
        case "hide":
          return t("op.hide", { s });
        case "style":
          return t("op.style", { s, css: Object.entries(op.c).map(([k, v]) => `${k}: ${v}`).join("; ") });
        case "move":
          return t(`op.move.${op.p}` as MessageKey, { s, to: `“${op.to}”` });
      }
    },
    segment(seg: SegmentRule | null | undefined): string {
      const parts: string[] = [];
      if (seg?.device?.length) parts.push(seg.device.map((d) => t(`device.${d}` as MessageKey)).join(", "));
      if (seg?.visitor?.length) parts.push(seg.visitor.map((v) => t(`visitor.${v}` as MessageKey)).join(", "));
      if (seg?.source?.length) parts.push(seg.source.map((s) => t(`source.${s}` as MessageKey)).join(", "));
      if (seg?.country?.length) parts.push(seg.country.join(", "));
      return parts.length ? parts.join(" · ") : t("segment.everyone");
    },
    page(pageType: string): string {
      return t(`page.${pageType}` as MessageKey);
    },
    metric(metric: string): string {
      return t(`metric.${metric}` as MessageKey);
    },
  };
}
