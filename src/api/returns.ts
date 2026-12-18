import { apiRequest } from "@/services/api.service";
import type { Page, Query, Shift } from "./purchases";

export interface ReturnableOrderItem {
  id: string;
  orderId: string;
  variantId: string;
  lotId: string | null;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  discountAmount: number;
  subtotal: number;
  netLineTotal?: number;
  defaultRefundUnitPrice?: number;
  remainingRefundAmount?: number;
  previouslyReturnedQty: number;
  returnableQty: number;
  variant: {
    id: string;
    sku: string;
    barcode: string | null;
    name: string;
    unitOfMeasure: string;
    isLockedForAudit?: boolean;
  };
  lot: {
    id: string;
    lotNumber: string;
    manufacturingDate: string | null;
    expirationDate: string;
  } | null;
}

export interface LookupOrderResult {
  order: {
    id: string;
    orderCode: string;
    createdAt: string;
    status: string;
    totalGrossAmount: number;
    discountAmount: number;
    totalNetAmount: number;
    shiftId: string;
    orderPayments?: Array<{
      id: string;
      paymentMethod: string;
      amount: number;
      createdAt: string;
    }>;
    previousReturns?: Array<{
      id: string;
      returnCode: string;
      createdAt: string;
      totalRefundAmount: number;
      refundMethod: string;
    }>;
    customer: {
      id: string;
      name: string;
      phone: string;
    } | null;
    cashier: {
      id: string;
      fullName: string;
      email: string;
    } | null;
  };
  items: ReturnableOrderItem[];
}

export interface CustomerReturnRecord {
  id: string;
  returnCode: string;
  createdAt: string;
  status: string;
  refundMethod: string;
  totalRefundAmount: number;
  originalOrder: {
    id: string;
    orderCode: string;
    createdAt: string;
    totalNetAmount: number;
    customer: { id: string; name: string; phone: string } | null;
  } | null;
  cashier: { id: string; fullName: string; email: string } | null;
  orders?: Array<{ id: string; orderCode: string; totalNetAmount: string | number }>;
  customerReturnItems: {
    id: string;
    returnQty: number;
    refundUnitPrice: number;
    refundAmount?: number;
    itemCondition: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
    variant: {
      id: string;
      sku: string;
      name: string;
      unitOfMeasure: string;
      costPrice?: number;
    } | null;
    lot: { id: string; lotNumber: string; expirationDate: string } | null;
  }[];
}

export interface SupplierItem {
  id: string;
  name: string;
  phone: string;
  contactPerson?: string;
  debtAmount: number;
}

export interface VendorReturnRecord {
  id: string;
  returnCode: string;
  createdAt: string;
  status: string;
  totalReturnValue?: number;
  supplierId: string;
  receiptId: string | null;
  receipt?: {
    id: string;
    receiptCode: string;
    receivedAt: string;
  } | null;
  supplier: {
    id: string;
    name: string;
    phone: string;
    debtAmount: number;
  } | null;
  createdByUser: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  items: {
    id: string;
    returnQty: number;
    returnUnitPrice?: number;
    unitCost?: number | null;
    stockCostValue?: number | null;
    costDifference?: number | null;
    variant: {
      id: string;
      sku: string;
      name: string;
      unitOfMeasure: string;
      costPrice?: number;
    } | null;
    lot: {
      id: string;
      lotNumber: string;
      expirationDate: string;
    } | null;
  }[];
}

const query = (params: Query) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  );

export interface OrderSearchItem {
  id: string;
  orderCode: string;
  createdAt: string;
  totalNetAmount: number;
  itemCount: number;
  itemsSummary?: string;
  returnCount?: number;
  returnedAmount?: number;
  cashierName?: string | null;
  paymentMethods?: string[];
  customer: {
    id: string;
    name: string;
    phone: string;
  } | null;
}

/** Where a lot came from and what is on hand of it now; the supplier is null for a lot that was never received (opening stock). */
export interface VendorReturnLotSource {
  lotItemId: string;
  lotNumber: string;
  variantId: string;
  sku: string;
  productName: string;
  expirationDate: string | null;
  quantityOnHand: number;
  unitCost: number;
  supplier: { id: string; name: string; isActive: boolean } | null;
  /** RECEIPT: from the lot's receipt; CATALOG: the SKU's preferred supplier, for a lot no receipt holds. */
  supplierFrom?: "RECEIPT" | "CATALOG" | null;
  receipt: { id: string; code: string; unitCost: number } | null;
  /** The near-expiry return terms the lot was bought on. returnable null: never stated (treated as no return). */
  returnTerms?: { returnable: boolean | null; refundPct: number | null; source: "RECEIPT" | "POLICY" | "NONE" };
  /** Whether the lot can go back today under its terms (window, cap, minimum order), and how many units. */
  returnInfo?: import("@/types/scrap").LotReturnInfo | null;
  /** How much of the lot is quarantined. Quarantined units can still go back. */
  quarantine?: { state: "NONE" | "PARTIAL" | "FULL"; quantity: number; stock: number; /** Defective quarantined units: they do not go back. */ defective?: number } | null;
  /** What earlier return slips already took back from the lot (cancelled slips left out). */
  returned?: { quantity: number; slips: number; lastAt: string | null };
}

export const returnsApi = {
  // F05 Customer Returns
  searchOrders: (q: string) =>
    apiRequest<{ items: OrderSearchItem[] }>(`/customer-returns/search-orders?q=${encodeURIComponent(q)}`),

  lookupOrder: (orderCode: string) =>
    apiRequest<LookupOrderResult>(`/customer-returns/lookup/${encodeURIComponent(orderCode)}`),

  listCustomerReturns: (params: Query) =>
    apiRequest<Page<CustomerReturnRecord>>(`/customer-returns?${query(params)}`),

  createCustomerReturn: (body: {
    orderCode?: string;
    originalOrderId?: string;
    refundMethod?: "CASH" | "BANK_TRANSFER" | "EXCHANGE_OFFSET" | "NONE";
    exchangePaymentMethod?: "CASH" | "BANK_TRANSFER";
    isUnverifiedOrigin?: boolean;
    items: {
      orderItemId?: string;
      variantId: string;
      lotId?: string | null;
      returnQty: number;
      refundUnitPrice?: number;
      itemCondition: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
      returnReason?: string;
    }[];
    exchangeItems?: {
      variantId: string;
      quantity: number;
    }[];
  }) =>
    apiRequest<any>("/customer-returns", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // F06 Vendor Returns
  listVendorReturns: (params: Query) =>
    apiRequest<Page<VendorReturnRecord>>(`/vendor-returns?${query(params)}`),

  getVendorReturn: (id: string) =>
    apiRequest<VendorReturnRecord>(`/vendor-returns/${encodeURIComponent(id)}`),

  getSuppliers: () => apiRequest<SupplierItem[]>("/vendor-returns/suppliers"),

  lotSource: (lotItemId: string) =>
    apiRequest<VendorReturnLotSource>(`/vendor-returns/lot-source?${new URLSearchParams({ lotItemId })}`),

  createVendorReturn: (body: {
    requestId: string;
    supplierId: string;
    receiptId?: string | null;
    items: {
      variantId: string;
      lotId?: string | null;
      returnQty: number;
      returnUnitPrice?: number;
      source?: "SELLABLE" | "DAMAGED_STOCK";
      itemCondition?: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
    }[];
  }) =>
    apiRequest<any>("/vendor-returns", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  shift: () => apiRequest<Shift | null>("/sales/cash-shifts/current"),
};
