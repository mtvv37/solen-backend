// Ready-made changes, with selectors that cover Online Store 2.0 themes (Dawn family and most
// themes built on Shopify's conventions). Always check them in preview: themes differ.

import type { Op } from "../shared/ops";
import type { PageType, SegmentRule } from "../shared/segments";
import type { Step } from "./insights";

export const SELECTORS = {
  addToCart: 'form[action*="/cart/add"] button[type="submit"]',
  productTitle: ".product__title h1, h1.product__title, .product-single__title, .product__info-container h1",
  productDescription: ".product__description, .product-single__description, .product__info-container .rte",
  productForm: 'form[action*="/cart/add"]',
  quantity: ".product-form__quantity, quantity-input",
  cartCheckout: 'button[name="checkout"], input[name="checkout"]',
} as const;

export interface Recipe {
  key: string;
  pageType: PageType;
  /** Merchant must write the text (claims about delivery, returns, quality must be true). */
  needsText: boolean;
  ops: (text: string) => Op[];
  /** Funnel steps this recipe is a plausible answer to. */
  steps: Step[];
  defaultSegment?: SegmentRule;
}

export const RECIPES: Recipe[] = [
  {
    key: "atc_label",
    pageType: "product",
    needsText: true,
    steps: ["product_to_cart"],
    ops: (text) => [{ t: "text", s: SELECTORS.addToCart, v: text }],
  },
  {
    key: "atc_emphasis",
    pageType: "product",
    needsText: false,
    steps: ["product_to_cart"],
    defaultSegment: { device: ["mobile"] },
    ops: () => [{ t: "style", s: SELECTORS.addToCart, c: { width: "100%", "font-size": "18px", padding: "16px 24px" } }],
  },
  {
    key: "reassurance_line",
    pageType: "product",
    needsText: true,
    steps: ["product_to_cart"],
    ops: (text) => [{ t: "insert", s: SELECTORS.productForm, p: "after", v: text, k: "note" }],
  },
  {
    key: "description_up",
    pageType: "product",
    needsText: false,
    steps: ["product_to_cart", "visit_to_product"],
    ops: () => [{ t: "move", s: SELECTORS.productDescription, to: SELECTORS.productTitle, p: "after" }],
  },
  {
    key: "cart_reassurance",
    pageType: "cart",
    needsText: true,
    steps: ["cart_to_checkout"],
    ops: (text) => [{ t: "insert", s: SELECTORS.cartCheckout, p: "before", v: text, k: "note" }],
  },
];

export function recipesForStep(step: Step): Recipe[] {
  return RECIPES.filter((r) => r.steps.includes(step));
}

export function recipe(key: string): Recipe | undefined {
  return RECIPES.find((r) => r.key === key);
}
