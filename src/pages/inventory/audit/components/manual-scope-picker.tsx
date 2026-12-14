import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '../../../../components/ui/input';
import { Spinner } from '../../../../components/ui/spinner';
import { auditApi } from '../../../../api/audit';
import { productWizardApi } from '../../../../api/product-wizard';
import { productsListApi } from '../../../../api/products-list';
import { getPrimaryImage } from '../../../../lib/image-utils';
import type { VariantLot } from '../../../../types/audit';
import { scrapStatusText } from '../../../../types/scrap';

const formatDate = (value: string | Date) => new Date(value).toLocaleDateString('vi-VN');

/**
 * The rows the owner picked, as the three lists the server expects.
 *
 * A level that is picked as a whole stays a single id: a product that was picked without
 * narrowing its SKUs travels as a product id, so the server takes all of its SKUs. As soon as
 * one child is narrowed, the parent travels as its children instead, so nothing is counted
 * that the owner did not pick.
 */
export interface ManualSelection {
  productIds: string[];
  variantIds: string[];
  lotItemIds: string[];
}

/** One SKU of a picked product, with the lots that were read for it. */
interface PickedVariant {
  id: string;
  sku: string;
  attributeText: string;
  onHand: number;
  lots: VariantLot[];
  /** True once the lots of this SKU were read, so an empty list means "no lot", not "not read". */
  lotsLoaded: boolean;
}

/** One picked product, with its SKUs. */
interface PickedProduct {
  id: string;
  name: string;
  imageUrl: string | null;
  variants: PickedVariant[];
}

/**
 * Why a lot cannot be counted, or null when it can.
 *
 * The wording matches the row editor on the audit detail page, so the owner reads one style of
 * message everywhere.
 */
export function lotBlockedReason(lot: VariantLot): string | null {
  if (lot.isScrapped) return 'đã bị hủy hàng';
  if (lot.isQuarantined) return 'đang cách ly';
  if (lot.hasOpenScrapOrder) {
    return `đang có phiếu hủy ${lot.scrapOrder?.scrapCode ?? ''} (${scrapStatusText(lot.scrapOrder?.status)})`;
  }
  if (Number(lot.onHand ?? 0) <= 0) return 'không còn tồn kho';
  return null;
}

/** The lots of a SKU that can be counted. */
function countableLots(lots: VariantLot[]): VariantLot[] {
  return lots.filter((lot) => lotBlockedReason(lot) === null);
}

interface ManualScopePickerProps {
  /** The three lists the server expects, rebuilt from the picks. */
  onChange: (value: ManualSelection) => void;
  /** True while the SKUs and the lots are still being read, so the owner cannot submit yet. */
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}

/**
 * The picker of the manual scope: the owner chooses the products, the SKUs and the lots.
 *
 * The three levels narrow each other: picking a product takes all of its SKUs and all of their
 * lots, and narrowing a SKU or a lot leaves only what the owner kept.
 */
export function ManualScopePicker({
  onChange,
  onBusyChange,
  disabled,
}: ManualScopePickerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<
    { id: string; name: string; imageUrl: string | null; skuCount: number }[]
  >([]);
  const [searching, setSearching] = useState(false);
  /**
   * The products the owner picked.
   *
   * This is the state of the picker itself. The selection that goes to the server is a
   * different thing: a narrowed product travels as its SKUs, so the picked products cannot be
   * read back from the published selection.
   */
  const [pickedProducts, setPickedProducts] = useState<string[]>([]);
  /** The SKUs and the lots of the picked products, read from the server. */
  const [details, setDetails] = useState<Record<string, PickedProduct>>({});
  /** The SKUs the owner picked, per product. */
  const [pickedVariants, setPickedVariants] = useState<Record<string, string[]>>({});
  /**
   * The lots the owner picked, per SKU. A missing entry means the whole SKU is counted, which
   * is what the owner wants when they do not narrow the SKU.
   */
  const [pickedLots, setPickedLots] = useState<Record<string, string[]>>({});
  /** The SKUs whose lot list is open. */
  const [expandedVariants, setExpandedVariants] = useState<string[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const { data } = await productsListApi.list({ q: query, status: 'active', pageSize: 60 });
        if (cancelled) return;
        setResults(
          data.items.map((item) => ({
            id: item.id,
            name: item.name,
            imageUrl: item.imageUrl,
            skuCount: item.skus.length,
          })),
        );
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  // The SKUs of the picked products are read once, so the owner can narrow them without
  // waiting for the server on every click.
  useEffect(() => {
    const missing = pickedProducts.filter((id) => !details[id]);
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        setLoadingDetails(true);
        for (const productId of missing) {
          const detail = await productWizardApi.getTemplate(productId);
          if (cancelled) return;
          const variants: PickedVariant[] = detail.productVariants
            .filter((variant) => variant.isActive !== false)
            .map((variant) => ({
              id: variant.id,
              sku: variant.sku,
              attributeText: variant.variantAttributeValues
                .map((entry) => entry.attributeValue.value)
                .join(' · '),
              onHand: (variant.inventoryBalances ?? []).reduce(
                (sum, balance) => sum + Number(balance.quantityOnHand ?? 0),
                0,
              ),
              lots: [],
              lotsLoaded: false,
            }));
          setDetails((prev) => ({
            ...prev,
            [productId]: {
              id: detail.id,
              name: detail.name,
              imageUrl: detail.imageUrl,
              variants,
            },
          }));
          // A picked product starts with all of its SKUs picked.
          setPickedVariants((prev) =>
            prev[productId] ? prev : { ...prev, [productId]: variants.map((v) => v.id) },
          );
        }
      } catch {
        // A product that cannot be read stays out of the selection; the owner picks another.
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickedProducts, details]);

  // The lots of the picked SKUs are read as well, so the owner can narrow them.
  const pickedVariantIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [productId, variantIds] of Object.entries(pickedVariants)) {
      for (const variantId of variantIds) {
        const product = details[productId];
        if (product?.variants.some((variant) => variant.id === variantId)) ids.add(variantId);
      }
    }
    return [...ids];
  }, [details, pickedVariants]);

  useEffect(() => {
    const missing = pickedVariantIds.filter((variantId) => {
      for (const product of Object.values(details)) {
        const variant = product.variants.find((entry) => entry.id === variantId);
        if (variant && !variant.lotsLoaded) return true;
      }
      return false;
    });
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        setLoadingDetails(true);
        for (const variantId of missing) {
          const data = await auditApi.getLots(variantId);
          if (cancelled) return;
          setDetails((prev) => {
            const next: Record<string, PickedProduct> = {};
            for (const [productId, product] of Object.entries(prev)) {
              next[productId] = {
                ...product,
                variants: product.variants.map((variant) =>
                  variant.id === variantId
                    ? { ...variant, lots: data.items, lotsLoaded: true }
                    : variant,
                ),
              };
            }
            return next;
          });
        }
      } catch {
        // A SKU whose lots cannot be read keeps an empty lot list.
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickedVariantIds, details]);

  useEffect(() => {
    onBusyChange?.(loadingDetails);
  }, [loadingDetails, onBusyChange]);

  /**
   * Rebuild the three lists from the picks.
   *
   * A product whose SKUs are all picked as a whole stays a product id, because the server takes
   * all of its SKUs and all of their lots. A product that was narrowed sends its SKUs instead.
   * A SKU whose lots were narrowed sends those lots on top of its id.
   */
  const published = useMemo(() => {
    const productIds: string[] = [];
    const variantIds: string[] = [];
    const lotItemIds: string[] = [];

    for (const productId of pickedProducts) {
      const product = details[productId];
      if (!product) continue;
      const picked = product.variants.filter((variant) =>
        (pickedVariants[productId] ?? []).includes(variant.id),
      );
      // A SKU whose lots were all unchecked is not counted at all, so it is left out here.
      const narrowed = picked.filter(
        (variant) => pickedLots[variant.id] !== undefined && pickedLots[variant.id].length > 0,
      );
      const dropped = picked.filter(
        (variant) => pickedLots[variant.id] !== undefined && pickedLots[variant.id].length === 0,
      );
      const whole = picked.filter((variant) => pickedLots[variant.id] === undefined);

      if (picked.length === product.variants.length && narrowed.length === 0 && dropped.length === 0) {
        productIds.push(productId);
        continue;
      }
      for (const variant of whole) variantIds.push(variant.id);
      for (const variant of narrowed) {
        variantIds.push(variant.id);
        lotItemIds.push(...(pickedLots[variant.id] ?? []));
      }
    }

    return { productIds, variantIds, lotItemIds };
  }, [details, pickedLots, pickedProducts, pickedVariants]);

  // The server is told about the picks as soon as they change. The lists are compared first,
  // so a click that changes nothing does not send the same body again.
  const lastPublished = useRef<ManualSelection | null>(null);
  useEffect(() => {
    const previous = lastPublished.current;
    const same =
      previous !== null &&
      previous.productIds.length === published.productIds.length &&
      previous.productIds.every((id) => published.productIds.includes(id)) &&
      previous.variantIds.length === published.variantIds.length &&
      previous.variantIds.every((id) => published.variantIds.includes(id)) &&
      previous.lotItemIds.length === published.lotItemIds.length &&
      previous.lotItemIds.every((id) => published.lotItemIds.includes(id));
    if (same) return;
    lastPublished.current = published;
    onChange(published);
  }, [published, onChange]);

  const toggleProduct = (productId: string) => {
    const picked = pickedProducts.includes(productId);
    setPickedProducts((prev) =>
      picked ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
    if (picked) {
      setPickedVariants((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
    }
  };

  const toggleVariant = (productId: string, variantId: string) => {
    const current = pickedVariants[productId] ?? [];
    const picked = current.includes(variantId);
    const next = picked ? current.filter((id) => id !== variantId) : [...current, variantId];
    setPickedVariants((prev) => ({ ...prev, [productId]: next }));
    // A SKU that is picked as a whole has all of its lots; narrowing it is a later choice.
    setPickedLots((prev) => {
      const copy = { ...prev };
      delete copy[variantId];
      return copy;
    });
    setExpandedVariants((prev) =>
      picked ? prev.filter((id) => id !== variantId) : [...prev, variantId],
    );
  };

  const toggleLot = (variantId: string, lotId: string) => {
    const product = Object.values(details).find((entry) =>
      entry.variants.some((variant) => variant.id === variantId),
    );
    const variant = product?.variants.find((entry) => entry.id === variantId);
    if (!variant) return;
    // The first lot the owner touches turns the SKU into a narrowed one: it starts from all
    // the lots that can be counted, so ticking one lot does not silently drop the others.
    const current = pickedLots[variantId] ?? countableLots(variant.lots).map((lot) => lot.id);
    const next = current.includes(lotId)
      ? current.filter((id) => id !== lotId)
      : [...current, lotId];
    setPickedLots((prev) => ({ ...prev, [variantId]: next }));
  };

  const isVariantPicked = (productId: string, variantId: string) =>
    (pickedVariants[productId] ?? []).includes(variantId);

  const isLotPicked = (variantId: string, lotId: string) => {
    const explicit = pickedLots[variantId];
    if (explicit) return explicit.includes(lotId);
    const product = Object.values(details).find((entry) =>
      entry.variants.some((variant) => variant.id === variantId),
    );
    const variant = product?.variants.find((entry) => entry.id === variantId);
    return variant ? countableLots(variant.lots).some((lot) => lot.id === lotId) : false;
  };

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="manual-products" className="text-sm font-semibold text-gray-900">
          Mặt hàng cần kiểm kê
        </label>
        <p className="mt-1 text-xs text-gray-500">
          Chọn mặt hàng, rồi bỏ chọn những SKU hoặc lô bạn không muốn kiểm kê. Chọn mặt hàng mà
          không chọn SKU thì lấy hết SKU và lô của mặt hàng đó.
        </p>
        <Input
          id="manual-products"
          type="text"
          placeholder="Tìm theo tên hoặc mã sản phẩm"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          className="mt-1"
        />
        {searching && (
          <div className="flex justify-center py-2">
            <Spinner className="h-4 w-4" />
          </div>
        )}
        {!searching && results.length === 0 && (
          <p className="mt-1 text-xs text-gray-500">Không tìm thấy sản phẩm</p>
        )}
        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-gray-200">
          {results.map((product) => {
            const picked = pickedProducts.includes(product.id);
            return (
              <label
                key={product.id}
                className="flex cursor-pointer items-center gap-2 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0 hover:bg-emerald-50"
              >
                <input
                  type="checkbox"
                  checked={picked}
                  disabled={disabled}
                  onChange={() => toggleProduct(product.id)}
                />
                {product.imageUrl ? (
                  <img
                    alt={product.name}
                    className="h-8 w-8 rounded border border-gray-200 object-cover"
                    loading="lazy"
                    src={getPrimaryImage(product.imageUrl) ?? undefined}
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate">{product.name}</span>
                <span className="shrink-0 text-xs text-gray-500">{product.skuCount} SKU</span>
              </label>
            );
          })}
        </div>
      </div>

      {pickedProducts.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-900">Dòng sẽ kiểm kê</p>
          {loadingDetails && (
            <div className="flex justify-center py-2">
              <Spinner className="h-4 w-4" />
            </div>
          )}
          {pickedProducts.map((productId) => {
            const product = details[productId];
            if (!product) return null;
            return (
              <div key={productId} className="rounded-md border border-gray-200 p-2">
                <p className="text-sm font-medium text-gray-800">{product.name}</p>
                {product.variants.map((variant) => (
                  <div key={variant.id} className="ml-3 mt-1 border-l border-gray-200 pl-3">
                    <div className="flex items-center gap-2 text-sm text-gray-700">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isVariantPicked(productId, variant.id)}
                          disabled={disabled}
                          onChange={() => toggleVariant(productId, variant.id)}
                        />
                        <span className="min-w-0 truncate">
                          {variant.sku}
                          {variant.attributeText ? ` • ${variant.attributeText}` : ''}
                        </span>
                      </label>
                      <span className="shrink-0 text-xs text-gray-500">tồn {variant.onHand}</span>
                      <button
                        type="button"
                        className="shrink-0 text-xs text-[var(--erp-primary)] underline"
                        disabled={disabled}
                        onClick={() =>
                          setExpandedVariants((prev) =>
                            prev.includes(variant.id)
                              ? prev.filter((id) => id !== variant.id)
                              : [...prev, variant.id],
                          )
                        }
                      >
                        {expandedVariants.includes(variant.id) ? 'Ẩn lô' : 'Chọn lô'}
                      </button>
                    </div>
                    {expandedVariants.includes(variant.id) && (
                      <div className="ml-3 mt-1">
                        {!variant.lotsLoaded && (
                          <p className="text-xs text-gray-500">Đang tải lô của SKU này...</p>
                        )}
                        {variant.lotsLoaded && variant.lots.length === 0 && (
                          <p className="text-xs text-gray-500">SKU này chưa có lô nào.</p>
                        )}
                        {variant.lots.map((lot) => {
                          const reason = lotBlockedReason(lot);
                          return (
                            <label
                              key={lot.id}
                              className="flex items-center gap-2 py-0.5 text-xs text-gray-600"
                            >
                              <input
                                type="checkbox"
                                checked={isLotPicked(variant.id, lot.id)}
                                disabled={disabled || reason !== null}
                                onChange={() => toggleLot(variant.id, lot.id)}
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {lot.lotNumber} • HSD {formatDate(lot.expirationDate)} • tồn{' '}
                                {lot.onHand}
                              </span>
                              {reason && (
                                <span className="shrink-0 text-amber-700">— {reason}</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
