// Declarative, sandboxed storefront changes. No HTML, no script, no arbitrary CSS:
// every change is one of five operations, validated on the server and applied by the runtime.

export type InsertPosition = "before" | "after" | "prepend" | "append";
export type MovePosition = "before" | "after";

export type Op =
  /** Replace the first visible text of the element, keeping icons and child elements. */
  | { t: "text"; s: string; v: string }
  /** Insert a short text line next to the element. */
  | { t: "insert"; s: string; p: InsertPosition; v: string; k?: "note" | "badge" }
  /** Hide the element. */
  | { t: "hide"; s: string }
  /** Set a few allowlisted CSS properties. */
  | { t: "style"; s: string; c: Record<string, string> }
  /** Move the element before or after another one. */
  | { t: "move"; s: string; to: string; p: MovePosition };

export type OpType = Op["t"];
export const OP_TYPES: readonly OpType[] = ["text", "insert", "hide", "style", "move"];
export const INSERT_POSITIONS: readonly InsertPosition[] = ["before", "after", "prepend", "append"];

export const LIMITS = {
  selector: 300,
  text: 280,
  opsPerVariant: 12,
  styleProps: 8,
} as const;

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(,\s*(0|1|0?\.\d+)\s*)?\)|transparent|currentcolor|inherit)$/i;
const LENGTH = /^(0|-?\d{1,4}(\.\d{1,2})?(px|em|rem|%|vw|vh))$/;
const BOX = /^((0|-?\d{1,4}(\.\d{1,2})?(px|em|rem|%))(\s+|$)){1,4}$/;
const SIZE = /^(auto|0|\d{1,4}(\.\d{1,2})?(px|em|rem|%|vw))$/;

/** Allowlisted CSS properties and the values each accepts. No url(), no expressions, no fonts. */
export const STYLE_RULES: Readonly<Record<string, RegExp>> = {
  color: COLOR,
  "background-color": COLOR,
  "border-color": COLOR,
  "font-size": LENGTH,
  "font-weight": /^(normal|bold|[1-9]00)$/,
  "font-style": /^(normal|italic)$/,
  "text-transform": /^(none|uppercase|lowercase|capitalize)$/,
  "text-decoration": /^(none|underline|line-through)$/,
  "text-align": /^(left|right|center|start|end)$/,
  "letter-spacing": /^(normal|0|-?\d{1,2}(\.\d{1,3})?(px|em|rem))$/,
  "line-height": /^(normal|\d{1,2}(\.\d{1,2})?(px|em|rem|%)?)$/,
  "border-radius": BOX,
  "border-width": BOX,
  "border-style": /^(none|solid|dashed|dotted)$/,
  padding: BOX,
  margin: BOX,
  "margin-top": LENGTH,
  "margin-bottom": LENGTH,
  width: SIZE,
  "max-width": SIZE,
  "min-height": SIZE,
  display: /^(block|flex|inline-block|inline-flex|grid)$/,
  order: /^-?\d{1,2}$/,
  position: /^(static|relative|sticky)$/,
  top: LENGTH,
  bottom: LENGTH,
  "z-index": /^\d{1,4}$/,
};

/** Elements that must never be the subject of a change. */
const FORBIDDEN_SUBJECTS = ["html", "head", "body", "script", "style", "link", "meta", "iframe", "noscript", "template", "base", "title"];

export type OpError =
  | "invalid_type"
  | "invalid_selector"
  | "forbidden_selector"
  | "invalid_text"
  | "invalid_position"
  | "invalid_style"
  | "too_many_ops";

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: OpError; index?: number; detail?: string };

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export function validateSelector(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") return { ok: false, error: "invalid_selector" };
  const s = raw.trim();
  if (!s || s.length > LIMITS.selector || CONTROL_CHARS.test(s)) return { ok: false, error: "invalid_selector" };
  // No braces, at-rules or "<": the selector is printed inside a <script> tag on the storefront.
  if (/[{};@<]/.test(s)) return { ok: false, error: "invalid_selector", detail: s };
  let depth = 0;
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (depth < 0) return { ok: false, error: "invalid_selector", detail: s };
  }
  if (depth !== 0) return { ok: false, error: "invalid_selector", detail: s };
  for (const part of splitSelectorList(s)) {
    const compounds = part.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean);
    const subject = compounds[compounds.length - 1] || "";
    const tag = (subject.match(/^[a-z][a-z0-9-]*/i)?.[0] || "").toLowerCase();
    if (FORBIDDEN_SUBJECTS.includes(tag)) return { ok: false, error: "forbidden_selector", detail: tag };
    if (!part.trim()) return { ok: false, error: "invalid_selector", detail: s };
  }
  return { ok: true, value: s };
}

/** Split "a, b:is(c, d)" on top-level commas only. */
export function splitSelectorList(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(" || ch === "[") {
      depth++;
    } else if (ch === ")" || ch === "]") {
      depth--;
    } else if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out;
}

function validateText(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") return { ok: false, error: "invalid_text" };
  const v = raw.replace(/\s+/g, " ").trim();
  // "<" and ">" are refused: text is set with textContent, but the config is printed inside a <script> tag.
  if (!v || v.length > LIMITS.text || CONTROL_CHARS.test(v) || /[<>]/.test(v)) return { ok: false, error: "invalid_text" };
  return { ok: true, value: v };
}

export function validateStyle(raw: unknown): ValidationResult<Record<string, string>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "invalid_style" };
  const entries = Object.entries(raw as Record<string, unknown>);
  if (!entries.length || entries.length > LIMITS.styleProps) return { ok: false, error: "invalid_style" };
  const out: Record<string, string> = {};
  for (const [prop, value] of entries) {
    const rule = STYLE_RULES[prop];
    const v = typeof value === "string" ? value.trim() : "";
    if (!rule || !v || !rule.test(v)) return { ok: false, error: "invalid_style", detail: `${prop}: ${String(value)}` };
    out[prop] = v;
  }
  return { ok: true, value: out };
}

/** Validate and normalise one operation coming from the admin form or the API. */
export function validateOp(raw: unknown): ValidationResult<Op> {
  if (!raw || typeof raw !== "object") return { ok: false, error: "invalid_type" };
  const o = raw as Record<string, unknown>;
  const sel = validateSelector(o.s);
  if (!sel.ok) return sel;
  switch (o.t) {
    case "text": {
      const v = validateText(o.v);
      return v.ok ? { ok: true, value: { t: "text", s: sel.value, v: v.value } } : v;
    }
    case "insert": {
      const v = validateText(o.v);
      if (!v.ok) return v;
      if (!INSERT_POSITIONS.includes(o.p as InsertPosition)) return { ok: false, error: "invalid_position" };
      const k = o.k === "badge" ? "badge" : "note";
      return { ok: true, value: { t: "insert", s: sel.value, p: o.p as InsertPosition, v: v.value, k } };
    }
    case "hide":
      return { ok: true, value: { t: "hide", s: sel.value } };
    case "style": {
      const c = validateStyle(o.c);
      return c.ok ? { ok: true, value: { t: "style", s: sel.value, c: c.value } } : c;
    }
    case "move": {
      const to = validateSelector(o.to);
      if (!to.ok) return to;
      if (o.p !== "before" && o.p !== "after") return { ok: false, error: "invalid_position" };
      return { ok: true, value: { t: "move", s: sel.value, to: to.value, p: o.p } };
    }
    default:
      return { ok: false, error: "invalid_type" };
  }
}

export function validateOps(raw: unknown): ValidationResult<Op[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "invalid_type" };
  if (raw.length > LIMITS.opsPerVariant) return { ok: false, error: "too_many_ops" };
  const out: Op[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = validateOp(raw[i]);
    if (!r.ok) return { ...r, index: i };
    out.push(r.value);
  }
  return { ok: true, value: out };
}

/** Every selector an operation reads, for anti-flicker and exposure checks. */
export function opSelectors(op: Op): string[] {
  return op.t === "move" ? [op.s, op.to] : [op.s];
}

// ---------------------------------------------------------------------------
// Risk: what a human must always approve (Solen governance: prices, promotions,
// checkout, legal, critical branding, and anything that hides the purchase path).

export type RiskLevel = "standard" | "sensitive";
export type RiskReason =
  | "price"
  | "promotion"
  | "checkout"
  | "legal"
  | "branding"
  | "claim"
  | "purchase_control"
  | "protected_selector";

export interface RiskReport {
  level: RiskLevel;
  reasons: RiskReason[];
}

const SELECTOR_RISK: Array<[RegExp, RiskReason]> = [
  [/price|money|amount|compare[-_]?at|unit[-_]?price|\bcost|\btax/i, "price"],
  [/discount|promo|coupon|\bsale\b|sale[-_]|saving|\bdeal|offer|remise|solde/i, "promotion"],
  [/checkout|payment|paiement|wallet|dynamic[-_]?checkout|subtotal|totals?\b|cart[-_]?total/i, "checkout"],
  [/polic(y|ies)|legal|terms|privacy|refund|cgv|mentions|consent|cookie/i, "legal"],
  [/logo|\bbrand|header__heading/i, "branding"],
];

const TEXT_RISK: Array<[RegExp, RiskReason]> = [
  [/\d[\d\s.,]*\s?(€|\$|£|¥|eur\b|usd\b|gbp\b|chf\b|cad\b)|(€|\$|£|¥)\s?\d/i, "price"],
  [/\d+\s?%|\bfree\b|gratuit|offert|remise|r[ée]duction|discount|promo|\bcode\b|soldes?\b|\bsale\b|bogo|1\s?\+\s?1|\bx\s?\d+\s?(fois|times)/i, "promotion"],
  [/livr|shipping|delivery|d[ée]lai|retour|return|rembours|refund|garanti|guarantee|warranty|\bstock\b|plus que \d|only \d|dernier|limit|expire|n[°o]\s?1|best[- ]?seller|meilleure vente|certifi|clinique|clinical|dermatolog/i, "claim"],
];

const PURCHASE_CONTROL = /button|submit|add[-_]?to[-_]?cart|product[-_]?form|buy|\[name=["']?add|form\b|quantity/i;

export function classifyRisk(ops: Op[], protectedSelectors: string[] = []): RiskReport {
  const reasons = new Set<RiskReason>();
  const guarded = protectedSelectors.map((p) => p.trim().toLowerCase()).filter(Boolean);
  for (const op of ops) {
    for (const sel of opSelectors(op)) {
      for (const [re, reason] of SELECTOR_RISK) if (re.test(sel)) reasons.add(reason);
      if (guarded.some((g) => sel.toLowerCase().includes(g))) reasons.add("protected_selector");
    }
    if (op.t === "text" || op.t === "insert") {
      for (const [re, reason] of TEXT_RISK) if (re.test(op.v)) reasons.add(reason);
    }
    if (op.t === "hide" && PURCHASE_CONTROL.test(op.s)) reasons.add("purchase_control");
  }
  const list = [...reasons];
  return { level: list.length ? "sensitive" : "standard", reasons: list };
}
