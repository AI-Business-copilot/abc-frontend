import { apiJson } from "@/lib/api-client";

export type SellingPricePolicy = {
  mode: "MANUAL" | "SUPPLIER" | "MARKUP" | "MARGIN" | "COST_PLUS";
  automatic: boolean;
  rate: string | null;
  referenceCost: string | null;
  referencePrice: string | null;
  supplierId: string | null;
  fixedCost: string;
  feeRate: string;
  targetRate: string;
  rounding: "NONE" | "NEAREST_1000" | "NEAREST_5000" | "UP_5000";
};
export type PriceCalculation = { rawPrice: string | null; price: string | null; formula: string; notice: string; actualMarkup: string | null; actualMargin: string | null; actualNetRate: string | null; requiresReview?: boolean };
export type SellingPriceProposal = PriceCalculation & {
  variantId: string; sku: string; oldPrice: string; cost: string; quantity: number;
  fingerprint: string; policyVersion: number; policy: SellingPricePolicy;
  action: "AUTO" | "REVIEW" | "KEEP" | "BLOCKED";
};
export type SellingPriceEvent = {
  id: string; sourceType: string; sourceId: string; policyVersion: number;
  decision: SellingPriceProposal; expectedFingerprint: string; status: string;
  createdBy: string | null; createdAt: string; reviewedBy: string | null; reviewedAt: string | null;
};
export type SellingPriceDetail = {
  variantId: string; sku: string; basePrice: string; fingerprint: string;
  policy: SellingPricePolicy | null; version: number; canManage: boolean;
  policySource: "CUSTOM" | "STORE" | "NONE"; hasStorePolicy: boolean;
  suppliers: { id: string; name: string }[];
  latestCost: string | null; latestReceiptCode: string | null;
  events: SellingPriceEvent[]; offset: number;
};
export type PricePreview = { policy: SellingPricePolicy; calculation: PriceCalculation; reverseCost: string | null };
export type PriceChoice = { variantId: string; apply: boolean };

export type StoreSellingPriceDetail = {
  policy: SellingPricePolicy | null; version: number; fingerprint: string; canManage: boolean;
  suppliers: { id: string; name: string }[];
  scope: { total: number; custom: number; inherited: number };
};
export type StoreSellingPricePreview = {
  policy: SellingPricePolicy; fingerprint: string; digest: string;
  summary: { total: number; custom: number; changes: number; unchanged: number; missingCost: number; review: number; blocked: number };
  rows: {
    variantId: string; sku: string; name: string; oldPrice: string; cost: string; price: string | null;
    costSource: "RECEIPT" | "COST"; receiptCode: string | null;
    status: "CUSTOM" | "KEEP" | "SUPPLIER_MISMATCH" | "MISSING_COST" | "REVIEW" | "BLOCKED" | "UNCHANGED" | "CHANGE";
    notice: string; calculation: PriceCalculation;
  }[];
};

const path = (id: string) => `/products/variants/${encodeURIComponent(id)}/selling-price-policy`;
const write = <T>(url: string, body: unknown, method = "POST") => apiJson<T>(url, { method, body: JSON.stringify(body) });
export const sellingPriceApi = {
  storeDetail: () => apiJson<StoreSellingPriceDetail>("/products/selling-price-defaults"),
  storePreview: (policy: SellingPricePolicy) => write<StoreSellingPricePreview>("/products/selling-price-defaults/preview", { policy }),
  storeSave: (body: { policy: SellingPricePolicy; expectedFingerprint: string; applyNow: boolean; expectedDigest?: string }) =>
    write<{ detail: StoreSellingPriceDetail; applied: number; blocked: number }>("/products/selling-price-defaults", body, "PUT"),
  inherit: (id: string, expectedFingerprint: string) => write<SellingPriceDetail>(`${path(id)}/inherit`, { expectedFingerprint }),
  detail: (id: string, offset = 0) => apiJson<SellingPriceDetail>(`${path(id)}?offset=${offset}`),
  preview: (id: string, body: unknown) => write<PricePreview>(`${path(id)}/preview`, body),
  save: (id: string, body: unknown) => write<SellingPriceDetail>(path(id), body, "PUT"),
  review: (id: string, eventId: string, apply: boolean, expectedFingerprint: string) => write<SellingPriceDetail>(`${path(id)}/events/${eventId}`, { apply, expectedFingerprint }),
};
