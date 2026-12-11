// Applies declarative operations to the live DOM, keeps them applied when the theme
// re-renders a section (variant change, cart drawer...), and can undo everything.

import type { Op } from "../../app/shared/ops";

type Undo = () => void;

interface Entry {
  scope: string;
  op: Op;
  /** Elements this entry touched, with how to undo, in application order. */
  touched: Array<{ el: Element; undo: Undo }>;
  /** Re-applications per element, capped so we never fight the theme forever. */
  counts: WeakMap<Element, number>;
  /** Insert ops: the node we inserted for each target. */
  inserted: WeakMap<Element, Element>;
}

const MAX_ELEMENTS = 50;
const MAX_REAPPLY = 25;

export function queryAll(selector: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector)).slice(0, MAX_ELEMENTS);
  } catch {
    return [];
  }
}

export function selectorExists(selector: string): boolean {
  try {
    return document.querySelector(selector) !== null;
  } catch {
    return false;
  }
}

function firstTextNode(el: Element): Text | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  return walker.nextNode() as Text | null;
}

function withSpacing(original: string, replacement: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? "";
  const trail = original.match(/\s*$/)?.[0] ?? "";
  return lead + replacement + trail;
}

/** Is the operation already in effect on this element? Lets re-renders trigger a re-apply. */
function isApplied(entry: Entry, el: Element): boolean {
  const op = entry.op;
  const style = (el as HTMLElement).style;
  switch (op.t) {
    case "text":
      return (firstTextNode(el)?.nodeValue ?? "").trim() === op.v;
    case "hide":
      return style?.getPropertyValue("display") === "none";
    case "style":
      return Object.entries(op.c).every(([prop, value]) => style?.getPropertyValue(prop) === value);
    case "insert": {
      const node = entry.inserted.get(el);
      if (!node || !node.isConnected) return false;
      if (op.p === "before") return el.previousElementSibling === node;
      if (op.p === "after") return el.nextElementSibling === node;
      return node.parentElement === el;
    }
    case "move": {
      const anchor = queryAll(op.to)[0];
      if (!anchor) return true; // nothing to move against: leave the page as it is
      return op.p === "before" ? anchor.previousElementSibling === el : anchor.nextElementSibling === el;
    }
  }
}

function applyOne(entry: Entry, el: Element): Undo | null {
  const op = entry.op;
  const html = el as HTMLElement;
  switch (op.t) {
    case "text": {
      const node = firstTextNode(el);
      if (!node) return null;
      const before = node.nodeValue ?? "";
      node.nodeValue = withSpacing(before, op.v);
      return () => {
        if (node.isConnected) node.nodeValue = before;
      };
    }
    case "hide": {
      const prev = html.style.getPropertyValue("display");
      const prio = html.style.getPropertyPriority("display");
      html.style.setProperty("display", "none", "important");
      return () => html.style.setProperty("display", prev, prio);
    }
    case "style": {
      const prev = Object.keys(op.c).map((p) => [p, html.style.getPropertyValue(p), html.style.getPropertyPriority(p)] as const);
      for (const [prop, value] of Object.entries(op.c)) html.style.setProperty(prop, value, "important");
      return () => {
        for (const [p, v, prio] of prev) html.style.setProperty(p, v, prio);
      };
    }
    case "insert": {
      const old = entry.inserted.get(el);
      if (old?.isConnected) old.remove();
      const node = document.createElement("div");
      node.className = op.k === "badge" ? "solen-badge" : "solen-note";
      node.setAttribute("data-solen", entry.scope);
      node.textContent = op.v;
      const where: InsertPosition = op.p === "before" ? "beforebegin" : op.p === "after" ? "afterend" : op.p === "prepend" ? "afterbegin" : "beforeend";
      el.insertAdjacentElement(where, node);
      entry.inserted.set(el, node);
      return () => node.remove();
    }
    case "move": {
      const anchor = queryAll(op.to)[0];
      if (!anchor || anchor === el || el.contains(anchor)) return null;
      const parent = el.parentNode;
      const next = el.nextSibling;
      anchor.insertAdjacentElement(op.p === "before" ? "beforebegin" : "afterend", el);
      return () => {
        if (parent && parent.isConnected) parent.insertBefore(el, next && next.parentNode === parent ? next : null);
      };
    }
  }
}

export class Applier {
  private entries: Entry[] = [];
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners: Array<() => void> = [];
  /** Number of elements changed per scope, for the preview badge and exposure checks. */
  readonly matched = new Map<string, number>();

  add(scope: string, ops: Op[]): void {
    for (const op of ops) {
      this.entries.push({ scope, op, touched: [], counts: new WeakMap(), inserted: new WeakMap() });
    }
  }

  get size(): number {
    return this.entries.length;
  }

  /** How many operations of a scope found at least one element. */
  matchedOps(scope: string): number {
    return this.entries.filter((e) => e.scope === scope && e.touched.length > 0).length;
  }

  /** Called after every pass, so callers can check exposures as the page builds up. */
  onPass(listener: () => void): void {
    this.listeners.push(listener);
  }

  run(): void {
    for (const entry of this.entries) {
      for (const el of queryAll(entry.op.s)) {
        if (isApplied(entry, el)) continue;
        const count = entry.counts.get(el) ?? 0;
        if (count >= MAX_REAPPLY) continue;
        let undo: Undo | null = null;
        try {
          undo = applyOne(entry, el);
        } catch {
          undo = null;
        }
        entry.counts.set(el, count + 1);
        if (undo) {
          entry.touched.push({ el, undo });
          if (count === 0) this.matched.set(entry.scope, (this.matched.get(entry.scope) ?? 0) + 1);
        }
      }
    }
    // Our own DOM writes must not schedule another pass.
    this.observer?.takeRecords();
    for (const l of this.listeners) l();
  }

  /** Apply now, then keep watching: during parsing on every mutation batch, afterwards at most every 150ms. */
  start(): void {
    this.run();
    if (typeof MutationObserver === "undefined") return;
    this.observer = new MutationObserver(() => {
      if (document.readyState === "loading") {
        this.run();
        return;
      }
      if (this.timer) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        this.run();
      }, 150);
    });
    this.observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Undo every change, newest first. Used by the kill path (consent withdrawn) and preview exit. */
  revertAll(): void {
    this.stop();
    for (const entry of [...this.entries].reverse()) {
      for (const { undo } of [...entry.touched].reverse()) {
        try {
          undo();
        } catch {
          // ignore
        }
      }
      entry.touched = [];
    }
  }
}
