import { apiRequest } from "@/services/api.service";
import { promotionsApi } from "@/api/promotions";
import type { Page, Query, Shift } from "./purchases";
import type { SearchVariantItem, SearchVariantsResponse } from "./inventory";

export type Customer = { id: string; name: string; phone: string };
export type BankTransferStatus = { configured: boolean; ownerNotified: boolean; completed?: boolean; status?: "PENDING" | "PROCESSING" | "PAID" | "CANCELLED" | "EXPIRED" | null; reason?: "BANK_MISSING" | "CONNECTION_REQUIRED" | "LEGACY_QR" | null; reconciliationRequired?: boolean; payment: { qrCode: string; amount: string; reference: string; checkoutUrl?: string; amountPaid?: number; amountRemaining?: number } | null };
export type PayosStatus = {
  configured: boolean;
  status: "PENDING" | "PAID" | "CANCELLED" | "EXPIRED" | "PROCESSING" | null;
  payment: { orderCode: number; amount: number; amountPaid: number; checkoutUrl: string; qrCode?: string; accountNumber?: string; accountName?: string; description?: string } | null;
};
export type SaleVariant = SearchVariantItem;
export type SaleReturnRecord = {
  id: string;
  returnCode: string;
  status: string;
  refundMethod: string;
  totalRefundAmount: string;
  createdAt: string;
  cashier: { id: string; fullName: string | null; email: string } | null;
  orders: { id: string; orderCode: string; totalNetAmount: string; createdAt: string }[];
  customerReturnItems: {
    id: string;
    orderItemId: string | null;
    variantId: string;
    returnQty: number;
    refundUnitPrice: string;
    refundAmount: string;
    itemCondition: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
    returnReason: string;
    variant: { id: string; sku: string; template: { name: string; unitOfMeasure: string | null } } | null;
    lotItem: { id: string; lot: { lotNumber: string } | null } | null;
  }[];
};

export type Sale = {
  id: string; orderCode: string; status: "DRAFT" | "COMPLETED" | "CANCELLED"; cashierId: string; shiftId: string; createdAt: string;
  totalGrossAmount: string;
  discountAmount: string;
  totalNetAmount: string;
  payosOrderCode?: string | null;
  bankTransferQr?: string | null;
  bankTransferReference?: string | null;
  returnCount?: number;
  returnedAmount?: number;
  itemsSummary?: string;
  cashier?: { id: string; fullName: string | null; email: string } | null;
  customer: Customer | null;
  promotionId: string | null;
  promotionSnapshot: {
    promotionId: string;
    name: string;
    discountType: "PERCENTAGE" | "FIXED_AMOUNT";
    discountValue: string;
    scope: "STORE" | "CATEGORY" | "PRODUCT";
    minOrderAmount: string | null;
    startsAt: string;
    endsAt: string;
    priority: number;
    updatedAt: string;
    targetIds: string[];
    discountAmount: string;
  } | null;
  orderItems: {
    id: string;
    variantId: string;
    quantity: number;
    unitPrice: string;
    discountAmount: string;
    subtotal: string;
    variant?: { sku: string; template: { name: string } };
    lotItem: { expirationDate: string; lot: { lotNumber: string } } | null;
  }[];
  orderPayments: {
    id: string;
    paymentMethod: "CASH" | "BANK_TRANSFER" | "PROMOTION";
    amount: string;
    paymentReference: string | null;
    cashReceived?: string | null;
    changeAmount?: string | null;
    createdAt: string;
  }[];
};
export type SaleDetail = Sale & {
  inventoryLedger: { id: string; variantId: string; createdAt: string; transactionType: string; quantityChanged: number; balanceAfter: number }[];
  customerReturns?: SaleReturnRecord[];
  exchangeFromReturn?: {
    id: string;
    returnCode: string;
    totalRefundAmount: string;
    originalOrder: { id: string; orderCode: string } | null;
  } | null;
};
const query = (params: Query & { compact?: boolean }) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
const read = <T>(path: string) => apiRequest<T>(`/sales${path}`);
const write = <T>(path: string, body: unknown) => apiRequest<T>(`/sales${path}`, { method: "POST", body: JSON.stringify(body) });
export type SaleListSummary = {
  totalOrders: number;
  draftCount: number;
  draftAmount: number;
  completedCount: number;
  completedAmount: number;
  returnedAmount: number;
  netCompletedAmount: number;
};

export type SaleListItem = Pick<Sale, "id" | "orderCode" | "status" | "createdAt" | "totalNetAmount" | "customer" | "cashier" | "itemsSummary" | "returnCount" | "returnedAmount"> & {
  orderPayments: Pick<Sale["orderPayments"][number], "paymentMethod">[];
};
export type SaleListResponse = Page<SaleListItem> & { summary?: SaleListSummary };

export const salesApi = {
  orders: (params: Query) => read<SaleListResponse>(`/orders?${query({ ...params, compact: true })}`),
  order: (id: string, options: { includeLedger?: boolean; signal?: AbortSignal } = {}) => apiRequest<SaleDetail>(`/sales/orders/${id}${options.includeLedger === false ? "?includeLedger=false" : ""}`, { signal: options.signal }),
  create: (body: { orderCode: string; customerId?: string; shiftId: string; items: { variantId: string; quantity: number }[] }) => write<Sale>("/orders", body),
  promotionPreview: (items: { variantId: string; quantity: number }[]) => promotionsApi.preview(items),
  pay: (id: string, paymentMethod: "CASH" | "BANK_TRANSFER", amount: string, paymentReference: string, cashReceived?: string) => write<Sale>(`/orders/${id}/payments`, { confirmed: true, paymentMethod, amount, ...(paymentReference.trim() ? { paymentReference: paymentReference.trim() } : {}), ...(paymentMethod === "CASH" && cashReceived !== undefined ? { cashReceived } : {}) }),
  cancel: (id: string) => write<Sale>(`/orders/${id}/cancel`, {}),
  bankTransferStatus: (id: string) => read<BankTransferStatus>(`/orders/${id}/bank-transfer`),
  createBankTransfer: (id: string) => write<BankTransferStatus>(`/orders/${id}/bank-transfer`, {}),
  checkAutomaticBankTransfer: (id: string) => write<BankTransferStatus>(`/orders/${id}/bank-transfer/check`, {}),
  confirmBankTransfer: (id: string) => write<{ completed: boolean }>(`/orders/${id}/bank-transfer/confirm`, { confirmed: true }),
  payosStatus: (id: string) => read<PayosStatus>(`/orders/${id}/payos`),
  createPayos: (id: string) => write<PayosStatus>(`/orders/${id}/payos`, {}),
  confirmPayos: (id: string) => write<{ completed: boolean }>(`/orders/${id}/payos/confirm`, {}),
  shift: () => read<Shift | null>("/cash-shifts/current"),
  openShift: (openingCash: string) => write<Shift>("/cash-shifts", { openingCash }),
  customers: (params: Query) => read<Page<Customer>>(`/customers?${query(params)}`),
  createCustomer: (name: string, phone: string) => write<Customer>("/customers", { name: name.trim(), phone: phone.trim() }),
  variants: (search: string, categoryId = "", options: { signal?: AbortSignal; includeCategories?: boolean } = {}) => apiRequest<SearchVariantsResponse>(`/inventory/variants?${new URLSearchParams({ search, categoryId, limit: "60", pricedOnly: "true", includeCategories: String(options.includeCategories !== false) })}`, { signal: options.signal }),
};
