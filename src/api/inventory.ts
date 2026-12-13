import { apiJson } from "@/lib/api-client";
import type { ProductUnitStock } from "@/api/products-list";

export type OpeningStockItemDetail = {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  attributeText?: string;
  unit?: string;
  unitOfMeasure?: string;
  hasLotTracking?: boolean;
  onHand?: number;
  quantity: number;
  unitCost: number;
  totalCost: number;
  lineTotal?: number;
  lotId?: string | null;
  lotNumber?: string | null;
  expirationDate?: string | null;
  manufacturingDate?: string | null;
};

export type OpeningStockDocument = {
  id: string;
  sheetId: string;
  lotId: string | null;
  lotNumber: string | null;
  name: string;
  docType: string;
  note: string | null;
  mimeType: string;
  fileSize: number;
  uploadedBy: string;
  createdAt: string | null;
  url: string | null;
};

export type OpeningStockSheetDetail = {
  id: string;
  code: string;
  note: string | null;
  status: "DRAFT" | "APPLIED" | "CANCELLED";
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  createdByEmail: string;
  totalItems: number;
  totalQuantity: number;
  totalValue: number;
  items: OpeningStockItemDetail[];
  documents?: OpeningStockDocument[];
};

export type OpeningStockSheetSummary = {
  id: string;
  code: string;
  note: string | null;
  status: string;
  createdByName: string;
  createdAt: string;
  appliedAt: string | null;
  itemCount: number;
  totalQty: number;
  totalValue: number;
};

export type OpeningStockListResponse = {
  items: OpeningStockSheetSummary[];
  stats: {
    totalSheets: number;
    appliedSheets: number;
    draftSheets: number;
    loadedSkuCount: number;
    totalSkuCount: number;
    totalOpeningValue: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export type LedgerEntry = {
  id: string;
  createdAt: string;
  transactionType: string;
  quantityChanged: number;
  balanceAfter: number;
  unitCost: number;
  totalCostValue: number;
  variantId: string;
  sku: string;
  productName: string;
  imageUrl?: string | null;
  createdBy: string;
  sheetCode?: string | null;
  docType?: string | null;
  docId?: string | null;
  docCode?: string | null;
  docStatus?: string | null;
  lotNumber?: string | null;
};

export type LedgerListResponse = {
  items: LedgerEntry[];
  stats: {
    totalRecords: number;
    positiveQuantity: number;
    negativeQuantity: number;
    totalIncreaseValue: number;
    totalDecreaseValue: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export type SearchVariantItem = {
  id: string;
  sku: string;
  barcode: string | null;
  productName: string;
  imageUrl: string | null;
  unit: string;
  hasLotTracking: boolean;
  categoryId: string | null;
  categoryName: string | null;
  /** Gia von (AVCO). Chi Owner (co `finance.read`) moi nhan duoc truong nay. */
  costPrice?: number;
  /** Gia mua cua lan nhap gan nhat, dung de prefill phieu nap ton. */
  lastReceivedCost?: number | null;
  basePrice: number;
  onHand: number;
  units?: ProductUnitStock[];
  damagedQuantity?: number;
  attributeText: string;
};

export type SearchVariantsResponse = {
  total: number;
  items: SearchVariantItem[];
  categories: Array<{ id: string; name: string; count: number }>;
};

export const inventoryApi = {
  listSheets: (params: { search?: string; status?: string; month?: string; page?: number; pageSize?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.search) sp.set("search", params.search);
    if (params.status) sp.set("status", params.status);
    if (params.month) sp.set("month", params.month);
    if (params.page) sp.set("page", String(params.page));
    if (params.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiJson<OpeningStockListResponse>(`/inventory/opening-sheets${qs ? `?${qs}` : ""}`);
  },

  searchVariants: (params: { search?: string; categoryId?: string; limit?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.search) sp.set("search", params.search);
    if (params.categoryId) sp.set("categoryId", params.categoryId);
    if (params.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString();
    return apiJson<SearchVariantsResponse>(`/inventory/variants${qs ? `?${qs}` : ""}`);
  },

  createSheet: (payload: {
    note?: string;
    apply?: boolean;
    items: Array<{
      variantId: string;
      quantity: number;
      unitCost: number;
      lotNumber?: string;
      manufacturingDate?: string;
      expirationDate?: string;
    }>;
  }) => {
    return apiJson<OpeningStockSheetDetail>("/inventory/opening-sheets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  importSheet: (file: File, options: { apply?: boolean; note?: string } = {}) => {
    const form = new FormData();
    form.append("file", file);
    if (options.apply) form.append("apply", "true");
    if (options.note) form.append("note", options.note);
    return apiJson<OpeningStockSheetDetail>("/inventory/opening-sheets/import", {
      method: "POST",
      body: form,
    });
  },

  getLedger: (params: { search?: string; type?: string; from?: string; to?: string; page?: number; pageSize?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.search) sp.set("search", params.search);
    if (params.type) sp.set("type", params.type);
    if (params.from) sp.set("from", params.from);
    if (params.to) sp.set("to", params.to);
    if (params.page) sp.set("page", String(params.page));
    if (params.pageSize) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiJson<LedgerListResponse>(`/inventory/ledger${qs ? `?${qs}` : ""}`);
  },

  getSheet: (id: string, limit = 500, offset = 0) => {
    return apiJson<OpeningStockSheetDetail>(`/inventory/opening-sheets/${id}?limit=${limit}&offset=${offset}`);
  },

  updateDraft: (id: string, payload: any) => {
    return apiJson<OpeningStockSheetDetail>(`/inventory/opening-sheets/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  applySheet: (id: string) => {
    return apiJson<OpeningStockSheetDetail>(`/inventory/opening-sheets/${id}/apply`, {
      method: "POST",
    });
  },

  deleteSheet: (id: string) => {
    return apiJson<{ success: boolean }>(`/inventory/opening-sheets/${id}`, {
      method: "DELETE",
    });
  },

  listSheetDocuments: (sheetId: string) => {
    return apiJson<{ items: OpeningStockDocument[] }>(`/inventory/opening-sheets/${sheetId}/documents`);
  },

  uploadSheetDocuments: (
    sheetId: string,
    files: File[],
    meta: { name?: string; docType?: string; note?: string; lotId?: string; lotNumber?: string } = {},
  ) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    if (meta.name) form.append("name", meta.name);
    if (meta.docType) form.append("docType", meta.docType);
    if (meta.note) form.append("note", meta.note);
    if (meta.lotId) form.append("lotId", meta.lotId);
    if (meta.lotNumber) form.append("lotNumber", meta.lotNumber);
    return apiJson<{ items: OpeningStockDocument[] }>(`/inventory/opening-sheets/${sheetId}/documents`, {
      method: "POST",
      body: form,
    });
  },

  removeSheetDocument: (documentId: string) => {
    return apiJson<{ id: string }>(`/inventory/opening-sheet-documents/${documentId}`, {
      method: "DELETE",
    });
  },

  getVariantLots: (variantId: string) => {
    return apiJson<{
      lots: Array<{
        id: string;
        lotNumber: string;
        manufacturingDate: string | null;
        expirationDate: string | null;
        quantityOnHand: number;
        damagedQuantity?: number;
        /** Why the till no longer sells from the lot (quarantined, at its near-expiry mark, expired), or null. */
        saleBlock?: string | null;
        status: string;
      }>;
    }>(`/inventory/variants/${variantId}/lots`);
  },
};
