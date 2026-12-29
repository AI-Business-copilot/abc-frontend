import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PermissionGate } from "@/components/common/permission-gate";
import { scrapApi } from "@/api/scrap";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { getPrimaryImage } from "@/lib/image-utils";
import { CatalogHeader } from "@/pages/products/catalog-header";
import {
  scrapStatusText,
  type ExpiringLot,
  type LotStatus,
  type ProductLotGroup,
  type ProductSkuLots,
} from "@/types/scrap";
import { CreateScrapDialog, brokenStock } from "./components/lot-dialogs";
import { LotHandlingOverview, LotHandlingPills, QuarantineDialog } from "./components/lot-handling";
import { canQuarantine, canReturnNow, NEXT_ACTION, quarantineButtonText, vendorReturnLink } from "@/lib/lot-handling-text";
import { AssignShelfDialog } from "./components/assign-shelf-dialog";
import { ScrapTaskDialog } from "./components/scrap-task-dialog";
import {
  LotLabelPrintModal,
  type PrintableLotItem,
} from "./components/lot-label-print-modal";
import { LotStatusBadge, Modal, formatDate, formatDaysLeft } from "./components/scrap-ui";
import { shelfLocationText } from "@/types/shelf";
import { useExpiringLots } from "./hooks/use-expiring-lots";

const filters: { value: LotStatus | undefined; label: string }[] = [
  { value: "HEALTHY", label: "Bình thường" },
  { value: undefined, label: "Cần xử lý" },
  { value: "WARNING", label: "Sắp hết hạn" },
  { value: "UNUSABLE", label: "Đã hết hạn" },
  { value: "QUARANTINED", label: "Đang cách ly" },
  { value: "SCRAPPED", label: "Đã hủy" },
];

/** Order of concern for a badge. SCRAPPED is terminal, so it is the least urgent. */
const severity: LotStatus[] = ["SCRAPPED", "HEALTHY", "WARNING", "QUARANTINED", "UNUSABLE"];

function worstStatus(items: ExpiringLot[]): LotStatus {
  let worst = 0;
  for (const item of items) {
    worst = Math.max(worst, severity.indexOf(item.effectiveStatus));
  }
  return severity[worst];
}

/** The SKU key is unique across products, because a SKU belongs to one product. */
function skuKey(product: ProductLotGroup, sku: ProductSkuLots) {
  return `${product.id}:${sku.id}`;
}

/** A product matches when its name, one of its SKUs or one of its lot numbers matches. */
function matches(product: ProductLotGroup, needle: string): boolean {
  if (product.name.toLowerCase().includes(needle)) return true;
  return product.skus.some(
    (sku) =>
      sku.sku.toLowerCase().includes(needle) ||
      sku.lots.some((lot) => lot.lotNumber.toLowerCase().includes(needle)),
  );
}

/**
 * True when the SKU itself matches the search, by its SKU code or by one of its lot numbers.
 *
 * The tree opens closed, so a search that only matches a lot number would find the product but
 * hide the lot that matched. Such a product is opened automatically when the staff searches.
 */
function skuMatches(sku: ProductSkuLots, needle: string): boolean {
  if (sku.sku.toLowerCase().includes(needle)) return true;
  return sku.lots.some((lot) => lot.lotNumber.toLowerCase().includes(needle));
}

export function LotsPage() {
  const navigate = useNavigate();
  // An alert links here with ?focus=<lot item id>: the list opens on that lot and marks it.
  const [params] = useSearchParams();
  const focusId = params.get("focus") ?? undefined;
  const { can, isStaff, isOwner } = usePermissions();
  const { profile } = useAuth();
  const [keyword, setKeyword] = useState("");
  const [scrapLot, setScrapLot] = useState<ExpiringLot | null>(null);
  const [shelfLot, setShelfLot] = useState<ExpiringLot | null>(null);
  // The lot whose units are being pulled off the shelf, and the lots whose handling details are open.
  const [quarantineLotItem, setQuarantineLotItem] = useState<ExpiringLot | null>(null);
  const [details, setDetails] = useState<Record<string, boolean>>({});
  // The lot the Owner is handing over to an employee.
  const [taskLot, setTaskLot] = useState<ExpiringLot | null>(null);
  const [auditLockLot, setAuditLockLot] = useState<{ lot: ExpiringLot; kind: "scrap" | "task" } | null>(null);
  // The lot items whose label is being printed.
  const [printLots, setPrintLots] = useState<PrintableLotItem[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The tree opens closed: the staff sees the products, then opens the one they need. This
  // records the explicit toggles, per product and per SKU.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const {
    lots, total, summary, status, page, totalPages, focus,
    loading, error, setError, changeStatus, goToPage, refetch,
  } = useExpiringLots(focusId);
  const highlightId = focus?.found ? focus.lotItemId : null;
  const scrolledTo = useRef<string | null>(null);

  // Once the row is on screen, bring it to the middle. It happens once per lot, so a refresh of
  // the list after the staff acts does not pull the page back.
  useEffect(() => {
    if (!highlightId || loading || scrolledTo.current === highlightId) return;
    const row = document.getElementById(`lot-row-${highlightId}`);
    if (!row) return;
    scrolledTo.current = highlightId;
    row.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [highlightId, loading, lots]);

  const highlightedLot = highlightId
    ? lots.flatMap((product) => product.skus.flatMap((sku) => sku.lots)).find((lot) => lot.id === highlightId)
    : undefined;

  // Only staff file scrap orders; the Owner reviews them instead.
  const canAct = isStaff && can("inventory.scrap.create");
  // The Owner never files a scrap order himself: the evidence photos have to come from the
  // person in front of the goods. He hands the lot over to one employee instead.
  const canAssignTask = isOwner && can("inventory.scrap.assign");
  // Putting goods on a shelf is a floor job, so the Owner can do it too. It is a separate
  // permission from the scrap order: putting a lot on a shelf never touches the stock.
  const canPlaceOnShelf = can("inventory.shelf.manage") || can("inventory.scrap.create");
  // Pulling a lot off the shelf and sending it back to the supplier, at its near-expiry mark.
  const canQuarantineLots = can("inventory.scrap.create");
  const canReturnVendor = isOwner || can("vendor_returns.create");
  const myUserId = profile?.user.id;
  const needle = keyword.trim().toLowerCase();

  // Matching drops the products that hold no match; the SKUs inside a match stay whole.
  const visible = needle ? lots.filter((product) => matches(product, needle)) : lots;

  // The tree opens closed, so a product shows only itself. Clicking it reveals the SKUs, and
  // clicking a SKU reveals its lots. An explicit toggle always wins over the search auto-open.
  const toggle = (key: string, open: boolean) =>
    setExpanded((current) => ({ ...current, [key]: !open }));

  /**
   * Whether a product shows its SKUs.
   *
   * A search opens the products that match, because the tree is closed by default and the
   * matching lot would otherwise stay hidden.
   */
  const productOpen = (product: ProductLotGroup) =>
    expanded[product.id] ??
    ((needle !== "" && matches(product, needle)) ||
      (highlightId !== null && product.skus.some((sku) => sku.lots.some((lot) => lot.id === highlightId))));

  /** Whether a SKU shows its lots. Same rule: a search opens the SKU that matched. */
  const skuOpen = (product: ProductLotGroup, sku: ProductSkuLots) =>
    expanded[skuKey(product, sku)] ??
    ((needle !== "" && skuMatches(sku, needle)) ||
      (highlightId !== null && sku.lots.some((lot) => lot.id === highlightId)));

  const setAllExpanded = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const product of visible) {
      next[product.id] = open;
      for (const sku of product.skus) next[skuKey(product, sku)] = open;
    }
    setExpanded(next);
  };

  /**
   * The lot items whose label can be printed: every lot of the products currently shown.
   *
   * A lot item without a code is left out, because a label without a QR would point at nothing.
   */
  const printableOf = (product: ProductLotGroup, sku: ProductSkuLots, lot: ExpiringLot): PrintableLotItem => ({
    id: lot.id,
    barcode: lot.barcode ?? null,
    lotNumber: lot.lotNumber,
    expirationDate: lot.expirationDate,
    productName: product.name,
    sku: sku.sku,
  });

  const printableLots = (): PrintableLotItem[] =>
    visible.flatMap((product) =>
      product.skus.flatMap((sku) =>
        sku.lots
          .filter((lot) => Boolean(lot.barcode))
          .map((lot) => printableOf(product, sku, lot)),
      ),
    );

  const cards = [
    { label: "SKU bình thường", value: summary.healthy, tone: "text-emerald-700" },
    { label: "SKU sắp hết hạn", value: summary.warning, tone: "text-amber-700" },
    { label: "SKU đã hết hạn", value: summary.unusable, tone: "text-rose-700" },
    { label: "SKU đang cách ly", value: summary.quarantined, tone: "text-amber-700" },
    { label: "SKU đã hủy", value: summary.scrapped, tone: "text-slate-600" },
  ];

  /** The Owner takes the task back, so any employee may file the scrap order again. */
  const removeTask = async (lot: ExpiringLot) => {
    setError(null);
    try {
      await scrapApi.unassignScrapTask(lot.lotId, lot.id);
      setMessage(`Đã gỡ giao việc lô ${lot.lotNumber}.`);
      void refetch({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gỡ được việc đã giao.");
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="lots" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
      <main className="mx-auto max-w-[1580px] space-y-5 px-5 py-5">
        <PermissionGate permission="inventory.lot.read">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Theo dõi lô hàng & hạn sử dụng</h1>
            <p className="mt-1 text-slate-600">
              Theo mặt hàng, rồi tới SKU và từng lô, sắp xếp theo hạn sử dụng gần nhất.
            </p>
          </div>

          {message && <Alert variant="success">{message}</Alert>}
          {error && <Alert variant="destructive">{error}</Alert>}
          {focus && !focus.found && !loading && (
            <Alert>
              Không tìm thấy lô hàng được nhắc trong cảnh báo. Lô có thể đã được xử lý hoặc không còn trong cửa hàng.
              Danh sách bên dưới là các lô cần xử lý.
            </Alert>
          )}
          {highlightedLot && !loading && (
            <Alert>
              Lô {highlightedLot.lotNumber} (SKU {highlightedLot.variant.sku}) được đánh dấu từ cảnh báo.
              {highlightedLot.effectiveStatus === "SCRAPPED" ? " Lô này đã được hủy." : ""}
              {highlightedLot.effectiveStatus === "QUARANTINED" ? " Lô này đang được cách ly." : ""}
              {highlightedLot.handling && highlightedLot.handling.nextAction !== "NONE" ? ` Việc cần làm: ${NEXT_ACTION[highlightedLot.handling.nextAction]}.` : ""}
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {cards.map((card) => (
              <Card className="p-5" key={card.label}>
                <p className="text-sm text-slate-500">{card.label}</p>
                <p className={`mt-2 text-3xl font-bold ${card.tone}`}>{card.value}</p>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filters.map((filter) => (
              <Button
                key={filter.label}
                onClick={() => changeStatus(filter.value)}
                size="sm"
                variant={status === filter.value ? "default" : "outline"}
              >
                {filter.label}
              </Button>
            ))}
            <div className="ml-auto flex gap-2">
              <Button onClick={() => setAllExpanded(true)} size="sm" variant="ghost">Mở rộng tất cả</Button>
              <Button onClick={() => setAllExpanded(false)} size="sm" variant="ghost">Thu gọn tất cả</Button>
              {/* F07: the label holds the QR of the lot item, so the staff can scan it while counting. */}
              <Button
                onClick={() => setPrintLots(printableLots())}
                size="sm"
                variant="outline"
              >
                In tem lô
              </Button>
            </div>
          </div>

          {loading ? (
            <Card className="p-8 text-center text-slate-500">Đang tải…</Card>
          ) : visible.length === 0 ? (
            <Card className="p-8 text-center text-slate-500">Không có lô hàng nào.</Card>
          ) : (
            <div className="space-y-4">
              {visible.map((product) => {
                const productLots = product.skus.flatMap((sku) => sku.lots);
                const productQty = productLots.reduce((sum, lot) => sum + lot.onHand, 0);
                const image = getPrimaryImage(product.imageUrl);
                const open = productOpen(product);
                return (
                  <Card className="overflow-hidden" key={product.id}>
                    {/* The whole box opens the product: the staff clicks the picture or the name. */}
                    <button
                      aria-expanded={open}
                      className="flex w-full gap-4 p-4 text-left transition hover:bg-slate-50"
                      onClick={() => toggle(product.id, open)}
                      type="button"
                    >
                      {image ? (
                        <img
                          alt={product.name}
                          className="h-28 w-28 shrink-0 rounded-lg border border-slate-200 object-cover"
                          loading="lazy"
                          src={image}
                        />
                      ) : (
                        <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">
                          Chưa có ảnh
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-3 text-slate-500">{open ? "▾" : "▸"}</span>
                          <h2 className="text-lg font-bold text-slate-900">{product.name}</h2>
                          <LotStatusBadge status={worstStatus(productLots)} />
                          <span className="text-sm text-slate-500">
                            {product.skus.length} SKU · {productLots.length} lô · tồn {productQty}
                          </span>
                        </div>
                      </div>
                    </button>

                    {open && (
                      <div className="space-y-3 px-4 pb-4">
                        {product.skus.map((sku) => {
                          const key = skuKey(product, sku);
                          const skuExpanded = skuOpen(product, sku);
                          return (
                            <div className="rounded-lg border border-slate-200" key={key}>
                              <button
                                aria-expanded={skuExpanded}
                                className="flex w-full items-center gap-2 bg-slate-50 px-3 py-2 text-left"
                                onClick={() => toggle(key, skuExpanded)}
                                type="button"
                              >
                                <span className="w-3 text-slate-500">{skuExpanded ? "▾" : "▸"}</span>
                                <span className="font-mono text-sm font-semibold">{sku.sku}</span>
                                <span className="text-xs text-slate-500">{sku.lots.length} lô</span>
                                <span className="ml-auto">
                                  <LotStatusBadge status={worstStatus(sku.lots)} />
                                </span>
                              </button>

                              {skuExpanded && (
                                <div className="divide-y divide-slate-100">
                                  {sku.lots.map((lot) => {
                                    const scrapOrder = lot.scrapOrder?.status === "COMPLETED" ? null : lot.scrapOrder;
                                    const blocked = lot.effectiveStatus === "SCRAPPED";
                                    const marked = lot.id === highlightId;
                                    // The Owner may have handed this lot to one employee. A lot with a
                                    // task belongs to that employee, so the others cannot file the
                                    // order for it.
                                    const task = lot.scrapTask;
                                    const assignedToMe = Boolean(task && task.assignedToUserId === myUserId);
                                    const assignedToOther = Boolean(task && !assignedToMe);
                                    // Mọi lô còn tồn đều lập được phiếu: lô hết hạn hủy cả lô, lô còn hạn
                                    // hủy một phần. Chỉ một phiếu đang chờ duyệt mới chặn phiếu mới.
                                    const broken = brokenStock(lot);
                                    const canFileScrap =
                                      canAct &&
                                      !blocked &&
                                      !assignedToOther &&
                                      scrapOrder?.status !== "PENDING" &&
                                      (broken > 0 || lot.onHand > 0);
                                    // A lot can be handed over when it still holds goods and has no
                                    // order waiting for review. A settled order (rejected, cancelled)
                                    // does not block it, and a lot already handed over can be
                                    // reassigned to another employee.
                                    const orderInProgress = scrapOrder?.status === "PENDING";
                                    const canHandOver =
                                      canAssignTask &&
                                      !blocked &&
                                      !orderInProgress;
                                    const handling = lot.handling ?? null;
                                    const showReturnSlip = canReturnVendor && !blocked && canReturnNow(handling);
                                    const showQuarantine = canQuarantineLots && !blocked && scrapOrder?.status !== "PENDING" && canQuarantine(handling);
                                    const detailsOpen = Boolean(details[lot.id]);
                                    return (
                                      <div key={lot.id}>
                                        <div
                                          aria-current={marked ? "true" : undefined}
                                          className={`flex flex-wrap items-center gap-3 px-3 py-2 text-sm${marked ? " bg-amber-50 ring-2 ring-inset ring-amber-400" : ""
                                            }`}
                                          id={`lot-row-${lot.id}`}
                                        >
                                          <span className="font-mono font-semibold text-slate-700">
                                            Lô {lot.lotNumber}
                                          </span>
                                          {marked && (
                                            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">
                                              Từ cảnh báo
                                            </span>
                                          )}
                                          <span className="text-slate-600">{formatDate(lot.expirationDate)}</span>
                                          <span
                                            className={
                                              lot.daysUntilExpiry <= 0
                                                ? "text-xs text-rose-600"
                                                : "text-xs text-slate-500"
                                            }
                                          >
                                            {formatDaysLeft(lot.daysUntilExpiry)}
                                          </span>
                                          <span className="text-xs text-emerald-700">Bán được: {lot.onHand}</span>
                                          <span className="text-xs text-rose-600">Hàng lỗi: {broken}</span>
                                          {lot.damagedFromAuditAvailable ? (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                                              Hàng lỗi từ kiểm kê: {lot.damagedFromAuditAvailable}
                                            </span>
                                          ) : null}
                                          {lot.held ? (
                                            <span className="text-xs text-amber-700">Đang chờ hủy: {lot.held}</span>
                                          ) : null}
                                          <span
                                            className={
                                              lot.shelfCell
                                                ? "text-xs text-slate-500"
                                                : "text-xs text-amber-700"
                                            }
                                          >
                                            {shelfLocationText(lot.shelfCell)}
                                          </span>
                                          {handling ? (
                                            <LotHandlingPills handling={handling} />
                                          ) : lot.effectiveStatus === "QUARANTINED" && lot.quarantineQty ? (
                                            <span className="text-xs text-amber-700">Cách ly: {lot.quarantineQty}</span>
                                          ) : null}
                                          <LotStatusBadge status={lot.effectiveStatus} />

                                          <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                                            {showReturnSlip && (
                                              <Link
                                                className="inline-flex h-8 items-center rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                                                to={vendorReturnLink(lot.id)}
                                              >
                                                Tạo phiếu trả NCC
                                              </Link>
                                            )}
                                            {showQuarantine && (
                                              <Button
                                                onClick={() => setQuarantineLotItem(lot)}
                                                size="sm"
                                                variant={handling?.nextAction === "QUARANTINE" ? "default" : "outline"}
                                              >
                                                {quarantineButtonText(handling)}
                                              </Button>
                                            )}
                                            {handling && (
                                              <Button
                                                aria-expanded={detailsOpen}
                                                onClick={() => setDetails((current) => ({ ...current, [lot.id]: !detailsOpen }))}
                                                size="sm"
                                                variant="ghost"
                                              >
                                                {detailsOpen ? "Ẩn xử lý" : "Xử lý cận date"}
                                              </Button>
                                            )}
                                            {canPlaceOnShelf && !blocked && (
                                              <Button
                                                onClick={() => setShelfLot(lot)}
                                                size="sm"
                                                variant="outline"
                                              >
                                                {lot.shelfCell ? "Đổi ô kệ" : "Gán ô kệ"}
                                              </Button>
                                            )}
                                            {lot.barcode && (
                                              <Button
                                                onClick={() => setPrintLots([printableOf(product, sku, lot)])}
                                                size="sm"
                                                variant="outline"
                                              >
                                                In tem lô
                                              </Button>
                                            )}
                                            {scrapOrder ? (
                                              <div className="flex items-center gap-2">
                                                {canFileScrap && (
                                                  <Button onClick={() => {
                                                    if (lot.isLockedForAudit) {
                                                      setAuditLockLot({ lot, kind: "scrap" });
                                                      return;
                                                    }
                                                    setScrapLot(lot);
                                                  }} size="sm">
                                                    Tạo phiếu hủy hàng
                                                  </Button>
                                                )}
                                                {/* The second counter sees the order as soon as they are assigned, whether they accepted it yet or not. */}
                                                {scrapOrder && (isOwner || myUserId === scrapOrder.createdBy || (Boolean(scrapOrder.secondCounterUserId) && myUserId === scrapOrder.secondCounterUserId)) && (
                                                  <Link
                                                    className="font-semibold text-[#0f4c3a] hover:underline"
                                                    to={`/inventory/scrap/${scrapOrder.id}`}
                                                  >
                                                    Xem phiếu
                                                  </Link>
                                                )}
                                                <span className="text-xs text-slate-500">
                                                  {scrapOrder.status === "PENDING"
                                                    ? "Đang chờ duyệt"
                                                    : `Trạng thái: ${scrapStatusText(scrapOrder.status)}`}
                                                </span>
                                              </div>
                                            ) : canAct && !blocked ? (
                                              <>
                                                <Button
                                                  disabled={assignedToOther}
                                                  onClick={() => {
                                                    if (lot.isLockedForAudit) {
                                                      setAuditLockLot({ lot, kind: "scrap" });
                                                      return;
                                                    }
                                                    setScrapLot(lot);
                                                  }}
                                                  size="sm"
                                                  title={assignedToOther ? `Lô đã giao cho ${task?.assignedToUserName || "nhân viên khác"}, chỉ người đó được lập phiếu hủy.` : undefined}
                                                >
                                                  Tạo phiếu hủy hàng
                                                </Button>
                                                {!canFileScrap && !assignedToOther && (
                                                  <span className="text-xs text-slate-400">
                                                    Lô không còn tồn để hủy
                                                  </span>
                                                )}
                                              </>
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                            {task && (
                                              <span className="text-xs text-slate-400">
                                                Đã giao cho {task.assignedToUserName || "nhân viên"}
                                                {assignedToMe ? " (bạn)" : ""}
                                              </span>
                                            )}
                                            {canAssignTask && task && (
                                              <Button
                                                onClick={() => void removeTask(lot)}
                                                size="sm"
                                                variant="outline"
                                              >
                                                Gỡ giao
                                              </Button>
                                            )}
                                            {canHandOver && (
                                              <Button
                                                onClick={() => {
                                                  if (lot.isLockedForAudit) {
                                                    setAuditLockLot({ lot, kind: "task" });
                                                    return;
                                                  }
                                                  setTaskLot(lot);
                                                }}
                                                size="sm"
                                                variant="outline"
                                              >
                                                Giao việc hủy hàng
                                              </Button>
                                            )}
                                          </span>
                                        </div>
                                        {detailsOpen && handling && (
                                          <div className="bg-slate-50 px-6 py-3">
                                            <LotHandlingOverview canEditPolicy={can("inventory.receive")} handling={handling} lotId={lot.lotId} lotItemId={lot.id} />
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">{total} sản phẩm · trang {page}/{totalPages}</span>
              <div className="flex gap-2">
                <Button disabled={page <= 1} onClick={() => goToPage(page - 1)} size="sm" variant="outline">Trước</Button>
                <Button disabled={page >= totalPages} onClick={() => goToPage(page + 1)} size="sm" variant="outline">Sau</Button>
              </div>
            </div>
          )}
        </PermissionGate>
      </main>

      {auditLockLot && (
        <Modal onClose={() => setAuditLockLot(null)} title={auditLockLot.kind === "scrap" ? "Không thể tạo phiếu hủy hàng" : "Không thể giao việc hủy hàng"}>
          <p className="text-sm text-slate-700">
            Không thể {auditLockLot.kind === "scrap" ? "tạo phiếu hủy hàng" : "giao việc hủy hàng"}{" "}
            {auditLockLot.lot.auditLock?.status === "DRAFT"
              ? "vì lô này đang trong đợt kiểm kê nháp"
              : "vì lô này còn trong kiểm kê"}
            {auditLockLot.lot.auditLock?.auditCode ? ` (kiểm kê: ${auditLockLot.lot.auditLock.auditCode})` : ""}.
          </p>
          <div className="mt-4 flex justify-end">
            <Button onClick={() => setAuditLockLot(null)} variant="outline">Đóng</Button>
          </div>
        </Modal>
      )}
      {scrapLot && (
        <CreateScrapDialog
          lot={scrapLot}
          onClose={() => setScrapLot(null)}
          onCreated={(orderId) => navigate(`/inventory/scrap/${orderId}`)}
        />
      )}
      {quarantineLotItem?.handling && (
        <QuarantineDialog
          handling={quarantineLotItem.handling}
          lot={{ id: quarantineLotItem.id, lotId: quarantineLotItem.lotId, lotNumber: quarantineLotItem.lotNumber, sku: quarantineLotItem.variant.sku }}
          onClose={() => setQuarantineLotItem(null)}
          onDone={(text) => {
            setQuarantineLotItem(null);
            setMessage(text);
            void refetch({ silent: true });
          }}
        />
      )}
      {shelfLot && (
        <AssignShelfDialog
          lot={shelfLot}
          onClose={() => setShelfLot(null)}
          onDone={() => {
            setShelfLot(null);
            setMessage("Đã gán ô kệ cho lô hàng.");
            void refetch();
          }}
        />
      )}
      {taskLot && (
        <ScrapTaskDialog
          lot={taskLot}
          onClose={() => setTaskLot(null)}
          onAssigned={() => {
            setTaskLot(null);
            setMessage(`Đã giao việc hủy hàng cho lô ${taskLot.lotNumber}.`);
            void refetch();
          }}
        />
      )}
      {printLots && (
        <LotLabelPrintModal
          lots={printLots}
          onClose={() => setPrintLots(null)}
          shopName={profile?.business?.name}
        />
      )}
    </div>
  );
}
