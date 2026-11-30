import type { PurchaseUnits, SupplierProduct } from "@/api/purchases";
import type { EditorLine } from "./orders";

export type PurchaseDefault = { purchaseUnit: string; unitsPerPurchase: number; price?: string };

export function purchaseDefault(item: PurchaseUnits): PurchaseDefault | undefined {
  return item.purchaseUnit && item.unitsPerPurchase && item.purchasePrice != null
    ? { purchaseUnit: item.purchaseUnit, unitsPerPurchase: item.unitsPerPurchase, price: item.purchasePrice } : undefined;
}

export function minimumPurchaseQty(minimum = 1, multiple = 1, factor = 1) {
  let a = factor; let b = multiple;
  while (b) { const remainder = a % b; a = b; b = remainder; }
  const purchaseStep = multiple / a;
  return String(Math.ceil(minimum / (factor * purchaseStep)) * purchaseStep);
}

export function supplierOrderLine(item: SupplierProduct): EditorLine {
  const catalog = item.catalog;
  const defaultPurchase = catalog ? purchaseDefault(catalog) : undefined;
  return {
    variantId: item.id, sku: item.sku, name: item.productName, baseUnit: item.unitOfMeasure || undefined,
    minOrderQty: catalog?.minOrderQty, orderMultiple: catalog?.orderMultiple,
    qty: minimumPurchaseQty(catalog?.minOrderQty, catalog?.orderMultiple, defaultPurchase?.unitsPerPurchase),
    price: defaultPurchase?.price ?? item.supplyPrice ?? "0", defaultPurchase, loosePrice: item.supplyPrice ?? "0",
    ...(defaultPurchase ? { purchaseUnit: defaultPurchase.purchaseUnit, unitsPerPurchase: String(defaultPurchase.unitsPerPurchase) } : {}),
  };
}
