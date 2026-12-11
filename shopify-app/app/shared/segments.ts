// Visitor segments, computed in the browser (runtime and pixel) and matched against experiment rules.
// Kept deliberately small: device, new vs returning, traffic source, market country.

export const DEVICES = ["mobile", "desktop"] as const;
export const VISITOR_TYPES = ["new", "returning"] as const;
export const SOURCES = ["direct", "search", "social", "paid", "email", "referral"] as const;

export type Device = (typeof DEVICES)[number];
export type VisitorType = (typeof VISITOR_TYPES)[number];
export type Source = (typeof SOURCES)[number];

export interface SegmentRule {
  device?: Device[];
  visitor?: VisitorType[];
  source?: Source[];
  /** ISO 3166-1 alpha-2 codes of the storefront market country. */
  country?: string[];
}

export interface VisitorSegment {
  device: Device;
  visitor: VisitorType;
  source: Source;
  country: string | null;
}

/** An empty or missing dimension means "everyone". */
export function matchSegment(rule: SegmentRule | undefined | null, seg: VisitorSegment): boolean {
  if (!rule) return true;
  if (rule.device?.length && !rule.device.includes(seg.device)) return false;
  if (rule.visitor?.length && !rule.visitor.includes(seg.visitor)) return false;
  if (rule.source?.length && !rule.source.includes(seg.source)) return false;
  if (rule.country?.length) {
    const country = seg.country ? seg.country.toUpperCase() : null;
    if (!country || !rule.country.map((c) => c.toUpperCase()).includes(country)) return false;
  }
  return true;
}

export function isEmptyRule(rule: SegmentRule | undefined | null): boolean {
  return !rule || (!rule.device?.length && !rule.visitor?.length && !rule.source?.length && !rule.country?.length);
}

/** Dawn and most Online Store 2.0 themes switch to the mobile layout below 750px. */
export const MOBILE_MAX_WIDTH = 749;

export function deviceFromWidth(width: number): Device {
  return width > 0 && width <= MOBILE_MAX_WIDTH ? "mobile" : "desktop";
}

const PAID_MEDIUM = /^(cpc|ppc|paid|paid[_-]?(social|search|media)|display|cpm|cpv|ads?|retargeting|remarketing|shopping)$/;
const EMAIL_MEDIUM = /^(e-?mail|newsletter|crm|sms|flow|campaign_email)$/;
const EMAIL_SOURCE = /^(klaviyo|mailchimp|omnisend|brevo|sendinblue|newsletter|shopify_email|privy|drip)$/;
const SOCIAL_SOURCE = /^(facebook|fb|instagram|ig|tiktok|pinterest|snapchat|linkedin|youtube|twitter|x|threads|reddit)$/;
const SEARCH_SOURCE = /^(google|bing|yahoo|duckduckgo|ecosia|qwant|yandex|baidu|brave|startpage)$/;
const PAID_CLICK_IDS = ["gclid", "gbraid", "wbraid", "dclid", "msclkid", "ttclid", "twclid", "li_fat_id", "epik", "sccid"];

const SEARCH_LABELS = ["google", "bing", "yahoo", "duckduckgo", "ecosia", "qwant", "yandex", "baidu", "startpage", "brave"];
const SOCIAL_LABELS = ["facebook", "instagram", "tiktok", "pinterest", "linkedin", "youtube", "reddit", "snapchat", "threads", "twitter", "whatsapp", "telegram", "discord"];
const SOCIAL_HOSTS = ["t.co", "x.com", "lnkd.in", "pin.it", "youtu.be", "fb.me"];

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function hasLabel(host: string, labels: string[]): boolean {
  const parts = host.split(".");
  return parts.some((p) => labels.includes(p));
}

/**
 * Traffic source of a landing page view. Call it on the first page of a session only:
 * later pages have the store itself as referrer.
 */
export function classifySource(input: { url: string; referrer: string; host: string }): Source {
  let params: URLSearchParams;
  try {
    params = new URL(input.url).searchParams;
  } catch {
    params = new URLSearchParams();
  }
  const medium = (params.get("utm_medium") || "").toLowerCase().trim();
  const source = (params.get("utm_source") || "").toLowerCase().trim();

  if (medium && PAID_MEDIUM.test(medium)) return "paid";
  if (PAID_CLICK_IDS.some((p) => params.has(p))) return "paid";
  if ((medium && EMAIL_MEDIUM.test(medium)) || (source && EMAIL_SOURCE.test(source))) return "email";
  if (medium.includes("social")) return "social";
  if (source && SOCIAL_SOURCE.test(source)) return "social";
  if (source && SEARCH_SOURCE.test(source)) return "search";

  const self = input.host.toLowerCase().replace(/^www\./, "");
  const ref = input.referrer ? hostOf(input.referrer) : null;
  if (!ref || ref === self) return params.has("fbclid") ? "social" : "direct";
  if (hasLabel(ref, SEARCH_LABELS)) return "search";
  if (SOCIAL_HOSTS.includes(ref) || hasLabel(ref, SOCIAL_LABELS) || params.has("fbclid")) return "social";
  return "referral";
}

/** Storefront template name (Liquid `template.name`) to the page types experiments can target. */
export const PAGE_TYPES = ["product", "collection", "index", "cart", "search", "page", "any"] as const;
export type PageType = (typeof PAGE_TYPES)[number];

export function pageTypeFromTemplate(template: string | null | undefined): PageType | null {
  const t = (template || "").toLowerCase();
  if (t === "product") return "product";
  if (t === "collection" || t === "list-collections") return "collection";
  if (t === "index") return "index";
  if (t === "cart") return "cart";
  if (t === "search") return "search";
  if (t === "page") return "page";
  return null;
}

/** Same mapping from a URL path, for the pixel (no Liquid there). */
export function pageTypeFromPath(path: string): PageType | null {
  const p = path.replace(/^\/[a-z]{2}(-[a-z]{2})?(?=\/|$)/i, ""); // strip a market prefix like /fr or /en-ca
  if (p === "/" || p === "") return "index";
  if (/^\/(collections\/[^/]+\/)?products\//.test(p)) return "product";
  if (/^\/collections(\/|$)/.test(p)) return "collection";
  if (/^\/cart\/?$/.test(p)) return "cart";
  if (/^\/search/.test(p)) return "search";
  if (/^\/pages\//.test(p)) return "page";
  return null;
}
