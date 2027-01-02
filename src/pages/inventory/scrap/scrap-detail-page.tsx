import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { PermissionGate } from "@/components/common/permission-gate";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { CatalogHeader } from "@/pages/products/catalog-header";
import { DisposalDossierPreviewModal } from "./components/dossier-preview-modal";
import { OwnerReviewPanel } from "./components/owner-review-panel";
import { ScrapCounterCard, scrapCounterTileLabel, counterPhotos, creatorPhotos } from "./components/scrap-counter-card";
import { ScrapCounterPanel } from "./components/scrap-counter-panel";
import {
  ScrapStatusBadge,
  formatDate,
  formatDateTime,
  formatMoney,
  rejectionReasonLabel,
} from "./components/scrap-ui";
import { disposalMethodText, scrapCauseCodeLabel } from "@/types/scrap";
import { useScrapOrder } from "./hooks/use-scrap-order";

/** Whose count the Owner settled on when approving: the creator's, the second counter's, or both (they agreed). */
export function approvedSourceLabel(order: { approvedByQtySource?: "CREATOR" | "SECOND_COUNTER" | null; countSourceChosen?: "CREATOR" | "SECOND_COUNTER" | null }): string {
  const source = order.approvedByQtySource ?? order.countSourceChosen ?? null;
  if (source === "SECOND_COUNTER") return "người đếm thứ hai";
  if (source === "CREATOR") return "người lập phiếu";
  return "hai số khớp nhau";
}

export function ScrapDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { profile } = useAuth();
  const { can, isOwner, isStaff } = usePermissions();
  const [keyword, setKeyword] = useState("");
  const { order, loading, error, refetch, refreshQuietly } = useScrapOrder(orderId);
  const [message, setMessage] = useState<string | null>(null);
  const [showDossier, setShowDossier] = useState(false);

  const pending = order?.status === "PENDING";
  const canReview = Boolean(pending && isOwner && can("inventory.scrap.approve"));
  // An employee may only see the other counter's count, reason and photos once the Owner approves.
  const canSeeOtherEmployee = isOwner || order?.status === "COMPLETED";
  const viewerId = profile?.user.id;
  const visibleCounts = canSeeOtherEmployee
    ? (order?.counts ?? [])
    : (order?.counts ?? []).filter((count) => count.counterUserId === viewerId);
  const visibleImages = canSeeOtherEmployee
    ? (order?.images ?? [])
    : (order?.images ?? []).filter((image) => image.uploadedBy === viewerId);

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="scrap" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
      <main className="mx-auto max-w-[1180px] space-y-5 px-5 py-5">
        <PermissionGate permission="inventory.lot.read">
          <Link className="text-sm font-semibold text-[#0f4c3a] hover:underline" to="/inventory/scrap">
            ← Danh sách phiếu hủy
          </Link>
          {loading && !order ? (
            <div className="flex justify-center py-16"><Spinner className="h-8 w-8 text-[#0f4c3a]" /></div>
          ) : error || !order ? (
            <Alert variant="destructive">{error || "Không tìm thấy phiếu hủy."}</Alert>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-mono text-3xl font-bold text-slate-900">{order.scrapCode}</h1>
                  <p className="mt-1 text-slate-600">
                    Tạo bởi {canSeeOtherEmployee || order.createdBy === profile?.user.id ? (order.createdByUser?.fullName ?? "—") : "—"} · {formatDateTime(order.createdAt)}
                  </p>
                  {order.lotItemId && (
                    <div className="mt-2">
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/inventory/lots?focus=${encodeURIComponent(order.lotItemId)}`}>
                          Xem lô hàng
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {/* The dossier can only be written for an approved order. */}
                  {order.status === "COMPLETED" && (
                    <Button onClick={() => setShowDossier(true)} size="sm" variant="outline">
                      Xem & tải hồ sơ tiêu hủy
                    </Button>
                  )}
                  <ScrapStatusBadge status={order.status} />
                </div>
              </div>

              {message && <Alert variant="success">{message}</Alert>}

              {order.status === "COMPLETED" && (
                <Alert variant="success">
                  Đã duyệt {order.approvedQty ?? "—"} sản phẩm theo số của {approvedSourceLabel(order)} bởi {order.approvedByUser?.fullName ?? "—"} lúc {formatDateTime(order.approvedAt)}.
                  Tổn thất ghi nhận: {formatMoney(order.totalLossValue)}.
                </Alert>
              )}
              {order.status === "REJECTED" && (
                <Alert variant="destructive">
                  Bị từ chối bởi {order.rejectedByUser?.fullName ?? "—"} lúc {formatDateTime(order.rejectedAt)}.
                  Lý do: {order.rejectionReasonCode ? rejectionReasonLabel[order.rejectionReasonCode] : "—"}
                  {order.rejectionNote && (
                    <span className="whitespace-pre-wrap break-words"> — {order.rejectionNote}</span>
                  )}                </Alert>
              )}
              {order.status === "CANCELLED" && (
                <Alert>
                  Đã hủy bởi {order.cancelledByUser?.fullName ?? "—"} lúc {formatDateTime(order.cancelledAt)}.
                  Tồn kho không thay đổi và {order.lotItemId ? "lô hàng" : "sản phẩm"} vẫn đang được cách ly.
                  {order.cancelledNote && (
                    <span className="whitespace-pre-wrap break-words"> — {order.cancelledNote}</span>
                  )}
                </Alert>
              )}

              <Card>
                <CardHeader><CardTitle>Thông tin phiếu</CardTitle></CardHeader>
                <CardContent>
                  <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    {[
                      ["Sản phẩm", `${order.variant.template.name} (${order.variant.sku})`],
                      // A product with no lot has no lot number and no expiry: the order was taken
                      // from the quantity that was quarantined on the variant itself.
                      ...(order.lotItemId
                        ? [
                          ["Số lô", order.lotItem?.lot.lotNumber ?? "—"],
                          ...(order.business?.industryType === "COSMETICS"
                            ? [["Hạn sử dụng", formatDate(order.lotItem?.expirationDate)]]
                            : []),
                        ]
                        : [["Cách ly", "Sản phẩm không có lô — hủy từ số lượng đã cách ly"]]),
                      [
                        "Số lượng hủy",
                        order.scrapQty === null ? "Ẩn với người kiểm kê thứ hai" : String(order.scrapQty),
                      ],
                      ["Loại hàng hủy", scrapCounterTileLabel(order)],
                      // The order may cover the broken units of a lot that is still sellable, the
                      // good units that are too old to keep, or the whole of an expired lot.
                      ...(order.scrapScope === "DEFECTIVE_UNITS"
                        ? [["Phạm vi hủy", "Hủy hàng lỗi · phần còn lại của lô vẫn bán được"]]
                        : order.scrapScope === "SELLABLE_UNITS"
                          ? [["Phạm vi hủy", "Hủy hàng tồn lâu ngày · phần còn lại của lô vẫn bán được"]]
                          : []),
                      // The detail only exists for the causes that mean physical damage.
                      ...(order.causeDetail ? [["Chi tiết hư hỏng", order.causeDetail]] : []),
                      // After approval: the settled number and whose count it came from.
                      ...(order.status === "COMPLETED"
                        ? [
                          ["Số lượng đã duyệt", String(order.approvedQty ?? "—")],
                          ["Duyệt theo số của", approvedSourceLabel(order)],
                          ["Người duyệt", order.approvedByUser?.fullName ?? "—"],
                        ]
                        : []),

                      // F10: gia von chi Owner (co `finance.read`) moi xem.
                      ...(can("finance.read") ? [["Giá vốn / sản phẩm", formatMoney(order.unitCost)]] : []),
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="font-semibold text-slate-900 whitespace-pre-wrap break-words">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Hồ sơ tiêu hủy</CardTitle></CardHeader>
                <CardContent>
                  <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    {[
                      ["Nguyên nhân", order.causeCode ? scrapCauseCodeLabel[order.causeCode] : "Chưa ghi nhận"],
                      [
                        "Phương thức tiêu hủy",
                        disposalMethodText(order.disposalMethod),
                      ],
                      // The council is written when the Owner approves the order.
                      ["Thành viên hội đồng", order.witnessNames ?? "Chưa ghi nhận"],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="font-semibold text-slate-900 whitespace-pre-wrap break-words">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Hai người kiểm kê độc lập</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  {(visibleCounts ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">Chưa có số đếm nào được gửi.</p>
                  ) : (
                    (visibleCounts ?? []).map((count) => (
                      <ScrapCounterCard
                        count={count}
                        countLabel={count.counterUserId === order.createdBy ? "Số đếm của người thứ nhất" : "Số đếm của người thứ hai"}
                        extraLabel={
                          count.counterUserId === order.createdBy && order.scrapQty !== null
                            ? String(order.scrapQty)
                            : null
                        }
                        images={counterPhotos(visibleImages, count.counterUserId)}
                        key={count.id}
                        label={scrapCounterTileLabel(order)}
                        note={
                          count.counterUserId === order.createdBy && !count.note
                            ? order.causeDetail
                            : count.note
                        }
                        onImageError={() => void refreshQuietly()}
                        value={count.countedQty + count.countedDamagedQty}
                      />
                    ))
                  )}
                  {canSeeOtherEmployee &&
                    !(visibleCounts ?? []).some((count) => count.counterUserId === order.createdBy) &&
                    order.createdByUser && (
                      <ScrapCounterCard
                        count={{
                          id: `creator-${order.id}`,
                          orderId: order.id,
                          counterUserId: order.createdBy,
                          countedQty: 0,
                          countedDamagedQty: 0,
                          note: order.causeDetail,
                          submittedAt: order.createdAt,
                        }}
                        countLabel="Số đếm của người thứ nhất"
                        images={creatorPhotos(visibleImages, order.createdByUser)}
                        key={`creator-${order.id}`}
                        label={scrapCounterTileLabel(order)}
                        onImageError={() => void refreshQuietly()}
                        value={order.scrapQty ?? 0}
                      />
                    )}
                </CardContent>
              </Card>

              <ScrapCounterPanel
                canCreate={can("inventory.scrap.create")}
                currentUserId={profile?.user.id}
                isOwner={isOwner}
                isStaff={isStaff}
                onChanged={(text) => {
                  setMessage(text);
                  void refetch();
                }}
                order={order}
              />

              {canReview && (
                <OwnerReviewPanel
                  onFinished={(text) => {
                    setMessage(text);
                    void refetch();
                  }}
                  onReload={refreshQuietly}
                  order={order}
                />
              )}

              {showDossier && (
                <DisposalDossierPreviewModal onClose={() => setShowDossier(false)} orderId={order.id} />
              )}
            </>
          )}
        </PermissionGate>
      </main>
    </div>
  );
}
