import { apiRequest } from "@/services/api.service";
import type { PriceChoice, SellingPriceProposal } from "./selling-price-policy";

export type Money = string;
export type PurchaseUnits = { purchaseUnit?: string | null; purchaseQty?: number | null; unitsPerPurchase?: number | null; purchasePrice?: Money | null; purchaseGroup?: string | null; extraQty?: number | null; extraPrice?: Money | null };
export type SupplierImportMapping = Partial<Record<"sku" | "name" | "price" | "supplierSku" | "unit" | "purchaseUnit" | "unitsPerPurchase" | "suggestedRetailPrice", number>>;
export type SupplierImportPriceBasis = "base" | "purchase";
/**
 * Near-expiry return terms a received lot line keeps: does the supplier take the lot back, the share of its cost it
 * refunds, and the days-left window it can go back in. Null returnable: not stated (treated as no return). The minimum
 * order is the policy's condition the line was checked against when it was received.
 */
export type ReturnTerms = {
  nearExpiryReturnable: boolean | null;
  nearExpiryRefundPct: number | string | null;
  nearExpiryMinDays?: number | null;
  nearExpiryMaxDays?: number | null;
  nearExpiryMinOrderQty?: number | null;
};
/** DAYS_7 / DAYS_14: the last 7 or 14 days up to today; MONTH / YEAR: the calendar month or year. */
export type ReturnCycle = "DAYS_7" | "DAYS_14" | "MONTH" | "YEAR";
/** A supplier's near-expiry return policy row. No SKU: the supplier's default for every product. */
export type ReturnPolicyInput = {
  variantId: string | null;
  returnable: boolean;
  refundPct: number | null;
  minDaysLeft: number | null;
  maxDaysLeft: number | null;
  packSize: number | null;
  minOrderQty: number | null;
  maxReturnQty: number | null;
  returnCycle: ReturnCycle | null;
  documentRef: string | null;
  note: string | null;
};
export type ReturnPolicy = ReturnPolicyInput & { id: string; variant: { id: string; sku: string; productName: string; isActive: boolean } | null; updatedAt: string };
export type SupplierImportPreview = { headers: string[]; mapping: SupplierImportMapping; priceBasis?: SupplierImportPriceBasis; issues: string[]; digest: string; valid: boolean; items: { row: number; sku: string; name: string; price: string; unit: string; basePrice?: string | null; suggestedRetailPrice?: Money | null; currentSellingPrice?: Money | null; plannedSellingPrice?: Money | null; pricingNotice?: string; purchaseUnit?: string | null; unitsPerPurchase?: number | null; purchasePrice?: string | null; action: string; currentName: string | null; error?: string }[] };
export type Page<T> = { items: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
export type PurchasePaymentPolicy = "FULL_ON_RECEIPT" | "INSTALLMENTS";
export type DebtFields = { payableAmount?: Money; creditAmount?: Money; netDebtAmount?: Money; returnCreditAmount?: Money; creditAppliedAmount?: Money; creditTransferredAmount?: Money };
export type PurchaseSchemaState = { paymentPolicyAvailable?: boolean; supplierLedgerAvailable?: boolean; schemaWarning?: string | null };
export type Supplier = PurchaseSchemaState & DebtFields & { storedDebtAmount?: Money; unallocatedCreditAmount?: Money; paymentPolicy?: PurchasePaymentPolicy | null; maxPayments?: number | null; paymentTerms?: string | null; paymentDueDays?: number | null; id: string; name: string; phone: string | null; contactPerson: string | null; debtAmount: Money; supplierCode: string | null; email: string | null; address: string | null; taxCode: string | null; note: string | null; isActive: boolean; returnPolicyCount?: number };
export type Variant = { id: string; sku: string; template: { name: string; unitOfMeasure: string | null; hasLotTracking: boolean } };
export type StockVariant = { id: string; sku: string; productName: string; costPrice: number; onHand: number; hasLotTracking: boolean; unitOfMeasure?: string | null };
export type SupplierCatalog = { supplierSku: string | null; supplierProductName: string | null; purchaseUnit?: string | null; unitsPerPurchase?: number | null; purchasePrice?: Money | null; minOrderQty: number; orderMultiple: number; leadTimeDays: number | null; isPreferred: boolean; isActive: boolean; note: string | null; priceUpdatedAt: string };
export type SupplierPayload = Partial<Pick<Supplier, "name" | "phone" | "contactPerson" | "supplierCode" | "email" | "address" | "taxCode" | "note" | "isActive" | "paymentTerms" | "paymentDueDays" | "paymentPolicy" | "maxPayments">> & { returnPolicies?: ReturnPolicyInput[] };
export type SupplierProduct = StockVariant & { catalog: SupplierCatalog | null; unitOfMeasure: string | null; isActive: boolean; supplyPrice: Money | null; lastPurchase: { id: string; receiptCode: string; receivedAt: string; actualCost: Money; receivedQty: number } | null };
export type OrderStatus = "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "COMPLETED" | "CLOSED_SHORT" | "CANCELLED";
export type ReceivingProgress = {
  maxReceipts: number | null; receiptCount: number; remainingQty: number;
  remainingReceipts: number | null; limitReached: boolean;
};
export type ReceivingLimitPayload = {
  maxReceipts: number | null; expectedMaxReceipts: number | null; expectedReceiptCount: number; reason: string;
};
export type OrderItem = PurchaseUnits & { id: string; variantId: string; variant: Variant; orderedQty: number; receivedQty: number; remainingQty: number; unitPrice: Money; subtotal: Money };
export type Receipt = PurchaseSchemaState & DebtFields & { paymentCount?: number | null; deliveryReference?: string | null; deliveryNote?: string | null; recordedAt?: string | null; createdByUser?: { fullName: string | null }; id: string; receiptCode: string; poId: string; status: "RECEIVED" | "CANCELLED"; receivedAt: string; totalAmount: Money; paidAmount: Money; debtAmount: Money; supplier: Pick<Supplier, "id" | "name">; po?: { id: string; poCode: string; paymentTerms?: string | null; paymentDueDate?: string | null; paymentPolicy?: PurchasePaymentPolicy | null; maxPayments?: number | null } };
export type OrderEvent = { action: string; at: string; userId: string; userName: string; maxReceipts?: string | null; previousMaxReceipts?: string; sourceOrderId?: string; sourcePoCode?: string; supplierReference?: string; reason?: string; fields?: string };
export type Confirmation = { maxReceipts?: number | null; paymentPolicy: PurchasePaymentPolicy; maxPayments: number | null; expectedOrderFingerprint: string; supplierReference?: string; paymentTerms?: string; paymentDueDate?: string | null };
export type Order = PurchaseSchemaState & { maxReceipts?: number | null; receiving?: ReceivingProgress; paymentPolicy?: PurchasePaymentPolicy | null; maxPayments?: number | null; approvalFingerprint?: string; paymentTerms?: string | null; paymentDueDate?: string | null; lifecycleHistory?: OrderEvent[]; id: string; poCode: string; supplierId: string; supplier: Pick<Supplier, "id" | "name" | "paymentTerms" | "paymentDueDays" | "paymentPolicy" | "maxPayments">; status: OrderStatus; orderDate: string; expectedDeliveryDate: string | null; purchaseOrderItems: OrderItem[]; purchaseReceipts: Receipt[]; totals: DebtFields & { orderedQty: number; receivedQty: number; orderedAmount: Money; receivedAmount: Money; paidAmount: Money; debtAmount: Money } };
export type ReceiptItem = PurchaseUnits & Partial<ReturnTerms> & { poItem?: { orderedQty: number; unitPrice: Money } | null; id: string; variant: Variant; receivedQty: number; actualCost: Money; subtotal: Money; lot: { id?: string; lotNumber: string; expirationDate: string; manufacturingDate: string | null } | null };
export type OrderSummary = Omit<Order, "purchaseOrderItems" | "purchaseReceipts">;
export type ReceiptDocumentSnapshot = {
  version: number;
  business: { name: string; address: string | null; phone: string | null };
  supplier: Pick<Supplier, "id" | "name" | "supplierCode" | "address" | "phone" | "taxCode" | "contactPerson">;
  creatorName: string | null;
  poCode: string | null;
  items: { receiptItemId: string; sku: string; barcode: string | null; name: string; unit: string | null; lotNumber: string | null; manufacturingDate: string | null; expirationDate: string | null }[];
};
export type ReceiptPhoto = { id: string; name: string; size: number; mimeType: string; uploadedAt: string; uploadedByName: string; url: string | null };
export type PhotoManifest = { name: string; size: number; sha256: string };
export type ReceiptDetail = Receipt & {
  payableAmount?: Money;
  documentSnapshot?: ReceiptDocumentSnapshot | null;
  business?: ReceiptDocumentSnapshot["business"];
  createdByUser?: { fullName: string | null };
  supplier: ReceiptDocumentSnapshot["supplier"];
  purchaseReceiptItems: ReceiptItem[];
  inventoryLedger: { id: string; createdAt: string; transactionType: string; quantityChanged: number; balanceAfter: number; totalCostValue: Money }[];
  vendorReturns?: Array<{
    id: string;
    returnCode: string;
    createdAt: string;
    status: string;
    totalReturnValue: number;
    createdByUser: { id: string; fullName: string | null } | null;
    items: Array<{
      id: string;
      returnQty: number;
      returnUnitPrice: number;
      sku: string;
      productName: string;
      lotNumber: string | null;
    }>;
  }>;
};
export type PaymentHistory = { supplierLedgerAvailable?: boolean; paidAmount: Money; recordedPaymentAmount: Money; untrackedPaidAmount: Money; historyComplete: boolean; items: { id: string; amount: Money; createdAt: string; paidAt?: string | null; paymentMethod?: string | null; cashSource?: "SHIFT" | "OUTSIDE_SHIFT" | null; paymentReference?: string | null; recipient?: string | null; bankSource?: string | null; evidenceCount?: number; legacy?: boolean; status?: string; reversedAt?: string | null; reversalReason?: string | null; reversedByUser?: { fullName: string | null }; createdByUser?: { fullName: string | null } }[] };
export type Shift = { id: string; status: string; openedAt: string; openingCash: Money };
export type Reconciliation = { supplierId: string; storedDebtAmount: Money; receiptDebtAmount: Money; vendorReturnCreditAmount: Money; calculatedDebtAmount: Money; difference: Money; applied: boolean };
export type OrderPayload = { sourceOrderId?: string; reorderReview?: ReorderReview; poCode: string; supplierId: string; orderDate: string; expectedDeliveryDate: string; items: (PurchaseUnits & { variantId: string; orderedQty: number; unitPrice: Money })[] };
export type PaymentPayload = { paidAmount: Money; expectedPaidAmount: Money; paymentRequestId: string; paidAt: string; paymentMethod: "CASH" | "BANK_TRANSFER"; cashSource?: "SHIFT" | "OUTSIDE_SHIFT"; paymentReference?: string; recipient?: string | null; bankSource?: string };
export type SupplierStatement = Reconciliation & { supplierName: string; supplierLedgerAvailable: boolean; payableAmount: Money; creditAmount: Money; unallocatedCreditAmount: Money; items: (DebtFields & { id: string; receiptCode: string; receivedAt: string; totalAmount: Money; paidAmount: Money; debtAmount: Money; po: { id: string; poCode: string } | null })[]; unlinkedReturns: { id: string; returnCode: string; totalReturnValue: Money; createdAt: string }[]; transfers?: { id: string; sourceReceiptId: string; targetReceiptId: string; amount: Money; reason: string; createdAt: string; createdBy: string; createdByName?: string }[]; audits?: { id: string; action: string; detail: Record<string, string>; createdAt: string; createdBy: string; createdByName?: string }[] };
export type ReceiptPayload = { initialPayment?: { paidAt: string; recipient?: string | null; paymentReference?: string; paymentMethod?: "CASH" | "BANK_TRANSFER"; cashSource?: "SHIFT" | "OUTSIDE_SHIFT"; bankSource?: string; evidencePhotoHashes?: string[] }; photoManifest?: PhotoManifest[]; receivedAt?: string; deliveryReference?: string | null; deliveryNote?: string | null; receiptCode: string; paidAmount: Money; items: (PurchaseUnits & Partial<ReturnTerms> & { poItemId: string; receivedQty: number; actualCost: Money; lotNumber?: string; expirationDate?: string; manufacturingDate?: string })[] };
export type Draft = { draftToken: string; expiresAt: string; totalAmount: Money; debtAmount: Money; receipt: ReceiptPayload & { sellingPriceSnapshot?: SellingPriceProposal[] } };
export type ReorderPeriod = "week" | "month" | "quarter" | "half_year" | "year";
export type ReorderCandidate = {
  id: string; poCode: string; orderDate: string; status: OrderStatus;
  supplier: { id: string; name: string }; itemCount: number; orderedQty: number; remainingQty: number; orderedAmount: Money;
};
export type ReorderReview = {
  reviewFingerprint: string; acknowledgeExcluded: boolean; acknowledgeOpenOrders: boolean;
  allowAdditionalDraft: boolean; reviewedPrices: boolean; reviewedVariantIds: string[];
};
export type ReorderPreview = {
  source: { id: string; poCode: string; orderDate: string; status: OrderStatus; itemCount: number; orderedQty: number; remainingQty: number };
  supplier: Supplier; reviewFingerprint: string;
  items: (PurchaseUnits & {
    variantId: string; sku: string; name: string; baseUnit: string | null; orderedQty: number; unitPrice: Money | null;
    sourceReceivedQty: number; onHand: number; incomingQty: number;
    loosePrice: Money; previousPrice: Money; previousExtraPrice: Money | null; priceChanged: boolean;
    packagingChanged: boolean; requiresPriceReview: boolean; priceUpdatedAt: string;
    catalogQuote: { purchaseUnit: string | null; unitsPerPurchase: number | null; purchasePrice: Money | null; supplyPrice: Money };
    minOrderQty: number; orderMultiple: number;
    defaultPurchase: { purchaseUnit: string; unitsPerPurchase: number; price: Money } | null;
  })[];
  excluded: { variantId: string; sku: string; reason: string }[]; warnings: string[];
  openOrderCount: number; openOrders: { id: string; poCode: string; orderDate: string; remainingQty: number }[];
  existingDraftCount: number; existingDrafts: { id: string; poCode: string; orderDate: string }[];
};

export type Query = { page?: number; pageSize?: number; search?: string; status?: string; from?: string; to?: string; supplierId?: string; isActive?: "true" | "false" | "all"; ids?: string; /** Suppliers only: open the list on the page holding this supplier. */ focus?: string };

function query(params: Query) {
  const values = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== "") values.set(key, String(value)); });
  return values.toString();
}
const read = <T>(path: string) => apiRequest<T>(`/purchases${path}`);
const write = <T>(path: string, body: unknown, method = "POST") => apiRequest<T>(`/purchases${path}`, { method, body: JSON.stringify(body) });

export const purchasesApi = {
  lookupSupplierTax: (taxCode: string) => read<{ taxCode: string; name: string; address: string; source: string }>(`/suppliers/tax-lookup?${new URLSearchParams({ taxCode })}`),
  previewSupplierImport: (id: string, file: File, mapping?: SupplierImportMapping, priceBasis: SupplierImportPriceBasis = "base") => {
    const body = new FormData(); body.append("file", file);
    if (mapping) body.append("mapping", JSON.stringify(mapping));
    body.append("priceBasis", priceBasis);
    return apiRequest<SupplierImportPreview>(`/purchases/suppliers/${id}/products/import/preview`, { method: "POST", body });
  },
  confirmSupplierImport: (id: string, file: File, preview: SupplierImportPreview) => {
    const body = new FormData(); body.append("file", file); body.append("mapping", JSON.stringify(preview.mapping)); body.append("digest", preview.digest);
    if (preview.priceBasis) body.append("priceBasis", preview.priceBasis);
    return apiRequest<{ created: number; linked: number; updated: number; total: number; sellingPricesApplied?: number; sellingPricesPending?: number }>(`/purchases/suppliers/${id}/products/import/confirm`, { method: "POST", body });
  },
  orders: (params: Query) => read<Page<Order>>(`/orders?${query(params)}`),
  orderSummaries: (params: Query) => read<Page<OrderSummary>>(`/orders?${query(params)}&view=summary`),
  order: (id: string) => read<Order>(`/orders/${id}`),
  reorderCandidates: (params: Query & { period: ReorderPeriod }) => read<Page<ReorderCandidate> & { period: ReorderPeriod; from: string; to: string }>(`/orders/reorder-candidates?${query(params)}`),
  reorderPreview: (id: string) => read<ReorderPreview>(`/orders/${id}/reorder-preview`),
  saveOrder: (body: OrderPayload, id?: string) => write<{ id: string }>(id ? `/orders/${id}` : "/orders", body, id ? "PATCH" : "POST"),
  finishOrder: (id: string, action: "cancel" | "close", reason: string) => write(`/orders/${id}/${action}`, { reason }),
  extendReceiving: (id: string, body: ReceivingLimitPayload) => write<{ id: string; maxReceipts: number | null; receiving: ReceivingProgress }>(`/orders/${id}/receiving-limit`, body),
  confirmDraft: (id: string, body: Confirmation) => write(`/orders/${id}/confirm`, body),
  receive: (id: string, body: ReceiptPayload) => write<{ id: string }>(`/orders/${id}/receipts`, body),
  preview: (id: string, body: ReceiptPayload) => write<Draft>(`/orders/${id}/receipt-drafts`, body),
  confirm: (id: string, draftToken: string, files: File[] = [], sellingPriceChoices: PriceChoice[] = []) => {
    if (!files.length) return write<{ id: string }>(`/orders/${id}/receipt-drafts/confirm`, { draftToken, ...(sellingPriceChoices.length ? { sellingPriceChoices } : {}) });
    const body = new FormData(); body.append("draftToken", draftToken);
    if (sellingPriceChoices.length) body.append("sellingPriceChoices", JSON.stringify(sellingPriceChoices));
    files.forEach(file => body.append("files", file));
    return apiRequest<{ id: string }>(`/purchases/orders/${id}/receipt-drafts/confirm`, { method: "POST", body });
  },
  receipts: (params: Query) => read<Page<Receipt>>(`/receipts?${query(params)}`),
  receipt: (id: string) => read<ReceiptDetail>(`/receipts/${id}`),
  receiptPhotos: (id: string) => read<{ items: ReceiptPhoto[] }>(`/receipts/${id}/photos`),
  updateReturnTerms: (receiptId: string, itemId: string, terms: ReturnTerms) => write<{ id: string } & ReturnTerms>(`/receipts/${receiptId}/items/${itemId}/return-terms`, terms, "PATCH"),
  pay: (id: string, payload: PaymentPayload, files: File[] = []) => {
    if (!files.length) return write(`/receipts/${id}/payment`, payload, "PATCH");
    const body = new FormData(); body.append("payload", JSON.stringify(payload)); files.forEach(file => body.append("files", file));
    return apiRequest(`/purchases/receipts/${id}/payment`, { method: "PATCH", body });
  },
  paymentEvidence: (id: string) => read<{ items: { id: string; name: string; url: string | null }[] }>(`/payments/${id}/evidence`),
  reversePayment: (id: string, reason: string) => write(`/payments/${id}/reverse`, { reason }),
  statement: (id: string) => read<SupplierStatement>(`/suppliers/${id}/statement`),
  transferCredit: (id: string, body: { requestId: string; sourceReceiptId: string; targetReceiptId: string; amount: Money; reason: string; expectedSourceCreditAmount: Money; expectedTargetPayableAmount: Money }) => write(`/suppliers/${id}/credit-transfers`, body),
  linkReturn: (id: string, body: { returnId: string; receiptId: string; reason: string }) => write(`/suppliers/${id}/link-return`, body),
  payments: (id: string) => read<PaymentHistory>(`/receipts/${id}/payments`),
  correct: (receipt: ReceiptDetail, items: (PurchaseUnits & { id: string; receivedQty: number; actualCost: Money; expectedReceivedQty: number; expectedActualCost: Money })[], reason: string) => write(`/receipts/${receipt.id}/items`, { expectedTotalAmount: receipt.totalAmount, items, reason }, "PATCH"),
  suppliers: (params: Query) => read<Page<Supplier> & { focus?: { supplierId: string; found: boolean; page?: number } }>(`/suppliers?${query(params)}`),
  createSupplier: (body: SupplierPayload) => write<Supplier>("/suppliers", body),
  updateSupplier: (id: string, body: SupplierPayload) => write<Supplier>(`/suppliers/${id}`, body, "PATCH"),
  supplierProducts: (id: string, params: Query, kind: "catalog" | "history" = "catalog") => read<Page<SupplierProduct> & { supplier: Supplier }>(`/suppliers/${id}/products?${query(params)}&kind=${kind}`),
  saveSupplierProduct: (id: string, variantId: string, supplyPrice: Money, conditions: Partial<SupplierCatalog> = {}) => write(`/suppliers/${id}/products`, { variantId, supplyPrice, ...conditions }, "PUT"),
  returnPolicies: (id: string) => read<{ policies: ReturnPolicy[] }>(`/suppliers/${id}/return-policies`),
  saveReturnPolicies: (id: string, policies: ReturnPolicyInput[]) => write<{ policies: ReturnPolicy[] }>(`/suppliers/${id}/return-policies`, { policies }, "PUT"),
  removeSupplierProduct: (id: string, variantId: string) => apiRequest(`/purchases/suppliers/${id}/products/${variantId}`, { method: "DELETE" }),
  shift: () => read<Shift | null>("/cash-shifts/current"),
  openShift: (openingCash: Money) => write<Shift>("/cash-shifts", { openingCash }),
  reconcile: (id: string) => read<Reconciliation>(`/suppliers/${id}/debt-reconciliation`),
  applyReconciliation: (preview: Reconciliation, reason: string) => write<Reconciliation>(`/suppliers/${preview.supplierId}/debt-reconciliation`, { apply: true, expectedDebtAmount: preview.storedDebtAmount, expectedCalculatedDebtAmount: preview.calculatedDebtAmount, reason }),
  variants: (search: string) => apiRequest<{ items: StockVariant[]; total: number }>(`/inventory/variants?${new URLSearchParams({ search, limit: "50" })}`),
};
