import { apiFetch, apiJson } from "@/lib/api-client";

export type AttributeValueOption = {
  id: string;
  value: string;
};

export type AttributeOption = {
  id: string;
  name: string;
  attributeValues: AttributeValueOption[];
};

export type AttributeValueRecord = {
  id: string;
  attributeId: string;
  value: string;
  createdAt: string;
};

export type AttributeRecord = {
  id: string;
  businessId: string;
  name: string;
  createdAt: string;
  attributeValues: AttributeValueRecord[];
};

export type UnitPayload = {
  name: string;
  factor: number;
  salePrice?: number | null;
};

export type VariantUnitRecord = {
  id: string;
  variantId: string;
  barcode: string | null;
  salePrice: string | number | null;
  isActive: boolean;
  /** Tồn của biến thể quy đổi theo đơn vị này (backend tính từ tồn đơn vị cơ sở). */
  onHand?: number;
  onHandBase?: number;
  unit?: { id: string; name: string; factor: number; isBase: boolean };
};

export type ProductUnitRecord = {
  id: string;
  businessId: string;
  templateId: string;
  name: string;
  factor: number;
  isBase: boolean;
  salePrice: string | number | null;
  sortOrder: number;
  isActive: boolean;
  variantUnits?: VariantUnitRecord[];
};

export type BarcodeResolution = {
  kind: "LOT_ITEM" | "VARIANT_UNIT" | "VARIANT";
  variant: {
    id: string;
    sku: string;
    barcode: string | null;
    basePrice: string | number;
    costPrice: string | number;
    productName: string;
    templateId: string;
    imageUrl: string | null;
    unitOfMeasure: string | null;
    hasLotTracking: boolean;
  };
  unit: { id: string | null; name: string; factor: number; isBase: boolean };
  lotItem: {
    id: string;
    manufacturingDate: string | null;
    expirationDate: string | null;
    lotNumber: string;
  } | null;
};

export type TemplatePayload = {
  code?: string | null;
  name?: string;
  categoryId?: string | null;
  unitOfMeasure?: string;
  hasLotTracking?: boolean;
  description?: string | null;
  imageUrl?: string | null;
  isActive?: boolean;
  units?: UnitPayload[];
};

export type TemplateRecord = {
  id: string;
  businessId: string;
  code: string | null;
  name: string;
  categoryId: string | null;
  unitOfMeasure: string | null;
  hasLotTracking: boolean | null;
  description: string | null;
  imageUrl: string | null;
  isActive: boolean | null;
};

export type GeneratedVariant = {
  id: string;
  sku: string;
  barcode: string | null;
  basePrice: string | number;
  costPrice: string | number;
  safetyStockQty: number;
  /** The backend sends it with the template detail. */
  isActive?: boolean | null;
  /** Stock of this SKU. The backend sends it with the template detail. */
  inventoryBalances?: { quantityOnHand: number | string }[];
  /** Tồn hiện tại theo đơn vị cơ sở. */
  onHand?: number;
  /** Chi tiết tồn theo lô (chỉ có khi sản phẩm theo dõi lô). */
  lots?: Array<{
    lotItemId: string;
    lotNumber: string;
    barcode: string | null;
    manufacturingDate: string | null;
    expirationDate: string | null;
    status: string;
    shelf: { code: string; level: number; slot: number } | null;
    quantityOnHand: number;
  }>;
  defaultShelf?: { id: string; code: string; level: number; slot: number } | null;
  /** Cac don vi lon (thung/hop) duoc bat cho bien the nay. */
  units?: VariantUnitRecord[];
  variantAttributeValues: {
    attribute: { id: string; name: string };
    attributeValue: { id: string; value: string };
  }[];
};

export type GeneratedVariantsResponse = {
  mode: "SINGLE" | "VARIANTS";
  count: number;
  variants: GeneratedVariant[];
};

export type TemplateDetail = TemplateRecord & {
  category: { id: string; name: string; parent: { id: string; name: string } | null } | null;
  units?: ProductUnitRecord[];
  productVariants: GeneratedVariant[];
};

export type OpeningStockPayload = {
  note?: string;
  apply?: boolean;
  items: {
    variantId: string;
    quantity: number;
    unitCost: number;
    lotNumber?: string;
    manufacturingDate?: string;
    expirationDate?: string;
  }[];
};

export type ProductImportField =
  | "templateCode"
  | "productName"
  | "category"
  | "baseUnit"
  | "hasLotTracking"
  | "sku"
  | "barcode"
  | "attributes"
  | "costPrice"
  | "basePrice"
  | "stockQuantity"
  | "safetyStockQty"
  | "isActive";

export type ProductUnitImportField =
  | "sku"
  | "unitName"
  | "factor"
  | "barcode"
  | "salePrice"
  | "initialQuantity"
  | "isActive";

export type ProductImportMapping = Partial<Record<ProductImportField, number>>;
export type ProductUnitImportMapping = Partial<Record<ProductUnitImportField, number>>;

export type ProductImportItem = {
  row: number;
  templateCode: string;
  productName: string;
  category: string;
  baseUnit: string;
  hasLotTracking: boolean;
  sku: string;
  barcode: string;
  attributesRaw: string;
  attributes: { name: string; value: string }[];
  costPrice: string;
  basePrice: string;
  /** Tồn tuyệt đối theo đơn vị cơ sở; null = giữ nguyên tồn hiện có. */
  stockQuantity: number | null;
  safetyStockQty: number;
  isActive: boolean;
  action: "create" | "update";
  templateAction: "create" | "reuse";
  templateKey: string;
  templateId: string | null;
  categoryId: string | null;
  variantId: string | null;
  error?: string;
};

export type ProductUnitImportItem = {
  row: number;
  sku: string;
  unitName: string;
  factor: number;
  barcode: string;
  salePrice: string | null;
  /** Tồn ban đầu theo chính đơn vị này; chỉ áp dụng khi đơn vị được tạo mới. */
  initialQuantity: number | null;
  isActive: boolean;
  action: "create" | "update";
  templateId: string | null;
  templateKey: string;
  variantId: string;
  unitId: string | null;
  variantUnitId: string | null;
  error?: string;
};

export type ProductImportPreview = {
  headers: string[];
  mapping: ProductImportMapping;
  unitHeaders: string[];
  unitMapping: ProductUnitImportMapping;
  issues: string[];
  items: ProductImportItem[];
  units: ProductUnitImportItem[];
  skipped: { row: number; reason: string }[];
  digest: string;
  valid: boolean;
  summary: {
    products: number;
    createProducts: number;
    updateProducts: number;
    newTemplates: number;
    units: number;
    createUnits: number;
    updateUnits: number;
    skipped: number;
  };
};

export type ProductImportResult = {
  openingSheetId?: string | null;
  templatesCreated: number;
  variantsCreated: number;
  variantsUpdated: number;
  unitsCreated: number;
  unitsUpdated: number;
  openingStockApplied?: number;
  warnings?: string[];
  skipped: number;
  total: number;
};

export type ShelfImportResult = {
  success: boolean;
  assigned: number;
  shelvesCreated: number;
  unmatched: string[];
  errors: string[];
  message: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return apiJson<T>(path, init);
}

export const productWizardApi = {
  attributes: () => request<AttributeRecord[]>("/products/attributes"),
  getAttribute: (id: string) => request<AttributeRecord>(`/products/attributes/${id}`),
  createAttribute: (name: string) =>
    request<AttributeRecord>("/products/attributes", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  updateAttribute: (id: string, name: string) =>
    request<AttributeRecord>(`/products/attributes/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  deleteAttribute: (id: string) =>
    request<{ id: string }>(`/products/attributes/${id}`, { method: "DELETE" }),
  addAttributeValue: (attributeId: string, value: string) =>
    request<AttributeValueOption>("/products/attributes/values", {
      method: "POST",
      body: JSON.stringify({ attributeId, value }),
    }),
  updateAttributeValue: (id: string, value: string) =>
    request<AttributeValueRecord>(`/products/attributes/values/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ value }),
    }),
  deleteAttributeValue: (id: string) =>
    request<{ id: string }>(`/products/attributes/values/${id}`, { method: "DELETE" }),
  createTemplate: (payload: TemplatePayload) =>
    request<TemplateRecord>("/products/templates", { method: "POST", body: JSON.stringify(payload) }),
  getTemplate: (id: string) => request<TemplateDetail>(`/products/templates/${id}`),
  updateTemplate: (id: string, payload: TemplatePayload) =>
    request<TemplateRecord>(`/products/templates/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  generateVariants: (
    templateId: string,
    attributes: { attributeId: string; attributeValueIds: string[] }[],
    defaults: { costPrice?: never; basePrice?: number },
  ) =>
    request<GeneratedVariantsResponse>(`/products/templates/${templateId}/variants/generate`, {
      method: "POST",
      body: JSON.stringify({ attributes, defaults }),
    }),
  bulkUpdateVariants: (
    templateId: string,
    variants: { id: string; costPrice?: never; basePrice: number; expectedBasePrice?: number; safetyStockQty: number; sku?: string; barcode?: string; isActive?: boolean }[],
  ) =>
    request<{ updated: number }>(`/products/templates/${templateId}/variants/bulk`, {
      method: "PATCH",
      body: JSON.stringify({ variants }),
    }),
  listUnits: (templateId: string) =>
    request<ProductUnitRecord[]>(`/products/templates/${templateId}/units`),
  createUnit: (templateId: string, payload: { name: string; factor: number; salePrice?: number | null; variantIds?: string[] }) =>
    request<ProductUnitRecord>(`/products/templates/${templateId}/units`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateUnit: (unitId: string, payload: { name?: string; factor?: number; salePrice?: number | null }) =>
    request<ProductUnitRecord>(`/products/units/${unitId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteUnit: (unitId: string) =>
    request<{ id: string }>(`/products/units/${unitId}`, { method: "DELETE" }),
  setUnitVariants: (templateId: string, unitId: string, variantIds: string[]) =>
    request<ProductUnitRecord[]>(`/products/templates/${templateId}/units/${unitId}/variants`, {
      method: "PUT",
      body: JSON.stringify({ variantIds }),
    }),
  updateVariantUnit: (variantUnitId: string, payload: { barcode?: string | null; salePrice?: number | null; isActive?: boolean }) =>
    request<VariantUnitRecord>(`/products/variant-units/${variantUnitId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  resolveBarcode: (barcode: string) =>
    request<BarcodeResolution>(`/products/barcode/${encodeURIComponent(barcode)}`),
  exportExcel: async (): Promise<Blob> => {
    const response = await apiFetch("/products/excel/export");
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      throw new Error(payload.message || payload.error || "Không xuất được file Excel.");
    }
    return response.blob();
  },
  previewImport: (file: File, productMapping?: ProductImportMapping, unitMapping?: ProductUnitImportMapping) => {
    const form = new FormData();
    form.append("file", file);
    if (productMapping && Object.keys(productMapping).length) form.append("productMapping", JSON.stringify(productMapping));
    if (unitMapping && Object.keys(unitMapping).length) form.append("unitMapping", JSON.stringify(unitMapping));
    return request<ProductImportPreview>("/products/excel/import/preview", { method: "POST", body: form });
  },
  confirmImport: (file: File, preview: ProductImportPreview) => {
    const form = new FormData();
    form.append("file", file);
    form.append("digest", preview.digest);
    if (Object.keys(preview.mapping).length) form.append("productMapping", JSON.stringify(preview.mapping));
    if (Object.keys(preview.unitMapping).length) form.append("unitMapping", JSON.stringify(preview.unitMapping));
    return request<ProductImportResult>("/products/excel/import/confirm", { method: "POST", body: form });
  },
  /** Tải file mẫu vị trí kệ (SKU → Kệ/Tầng/Ô). */
  exportShelfExcel: async (): Promise<Blob> => {
    const response = await apiFetch("/products/excel/shelf/export");
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      throw new Error(payload.message || payload.error || "Không xuất được file vị trí kệ.");
    }
    return response.blob();
  },
  /** Nhập file vị trí kệ và gán kệ mặc định cho từng SKU. */
  importShelf: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ShelfImportResult>("/products/excel/shelf/import/confirm", { method: "POST", body: form });
  },
  createOpeningStock: (payload: OpeningStockPayload) =>
    request<{ id: string; code: string | null }>("/inventory/opening-sheets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createCategory: (payload: { name: string; parentId?: string | null; description?: string }) =>
    request<{ id: string; name: string }>("/categories", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
