import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { PermissionGate } from "@/components/common/permission-gate";
import { useConfirm } from "@/components/common/confirm-provider";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { CatalogHeader } from "@/pages/products/catalog-header";
import { DisposalDossierPreviewModal } from "./components/dossier-preview-modal";
import { OwnerReviewPanel } from "./components/owner-review-panel";
import { ScrapCounterPanel } from "./components/scrap-counter-panel";
import { ScrapGallery } from "./components/scrap-gallery";
import {
  ScrapStatusBadge,
  formatDate,
  formatDateTime,
  formatMoney,
  rejectionReasonLabel,
} from "./components/scrap-ui";
import { disposalMethodText, scrapCauseCodeLabel } from "@/types/scrap";
import { scrapApi } from "@/api/scrap";
import { useScrapOrder } from "./hooks/use-scrap-order";

export function ScrapDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { profile } = useAuth();
  const { can, isOwner, isStaff } = usePermissions();
  const confirm = useConfirm();
  const [keyword, setKeyword] = useState("");
  const { order, loading, error, refetch, refreshQuietly } = useScrapOrder(orderId);
  const [message, setMessage] = useState<string | null>(null);
  const [showDossier, setShowDossier] = useState(false);

  const pending = order?.status === "PENDING";
  const canReview = Boolean(pending && isOwner && can("inventory.scrap.approve"));
  // An approved order stays in the stock until the goods are physically destroyed. Only the
  // Owner records that day, once.
  const canConfirmDisposal = Boolean(order && order.status === "COMPLETED" && !order.disposalDate && isOwner && can("inventory.scrap.approve"));

  const confirmDisposal = async () => {
    if (!order) return;
    await confirm({
      title: "Xác nhận tiêu hủy",
      message: "Xác nhận hàng trên phiếu này đã được tiêu hủy thật? Tồn kho sẽ giảm đúng số lượng đã duyệt và thao tác không thể hoàn tác.",
      confirmLabel: "Xác nhận tiêu hủy",
      onConfirm: async () => {
        try {
          await scrapApi.confirmScrapDisposal(order.id);
          setMessage("Đã xác nhận tiêu hủy. Tồn kho đã được cập nhật.");
          await refreshQuietly();
        } catch (err) {
          setMessage(err instanceof Error ? err.message : "Không xác nhận được tiêu hủy.");
        }
      },
    });
  };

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
                    Tạo bởi {order.createdByUser?.fullName ?? "—"} · {formatDateTime(order.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {/* The dossier can only be written for an approved order. */}
                  {order.status === "COMPLETED" && (
                    <Button onClick={() => setShowDossier(true)} size="sm" variant="outline">
                      Xem & tải hồ sơ tiêu hủy
                    </Button>
                  )}
                  {canConfirmDisposal && (
                    <Button onClick={() => void confirmDisposal()} size="sm">
                      Xác nhận tiêu hủy
                    </Button>
                  )}
                  <ScrapStatusBadge status={order.status} />
                </div>
              </div>

              {message && <Alert variant="success">{message}</Alert>}

              {order.status === "COMPLETED" && (
                <Alert variant="success">
                  Đã duyệt bởi {order.approvedByUser?.fullName ?? "—"} lúc {formatDateTime(order.approvedAt)}.
                  Tổn thất ghi nhận: {formatMoney(order.totalLossValue)}.
                </Alert>
              )}
              {order.status === "REJECTED" && (
                <Alert variant="destructive">
                  Bị từ chối bởi {order.rejectedByUser?.fullName ?? "—"} lúc {formatDateTime(order.rejectedAt)}.
                  Lý do: {order.rejectionReasonCode ? rejectionReasonLabel[order.rejectionReasonCode] : "—"}
                  {order.rejectionNote ? ` — ${order.rejectionNote}` : ""}
                </Alert>
              )}
              {order.status === "CANCELLED" && (
                <Alert>
                  Đã hủy bởi {order.cancelledByUser?.fullName ?? "—"} lúc {formatDateTime(order.cancelledAt)}.
                  Tồn kho không thay đổi và {order.lotItemId ? "lô hàng" : "sản phẩm"} vẫn đang được cách ly.
                  {order.cancelledNote ? ` — ${order.cancelledNote}` : ""}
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
                      // The order may cover the broken units of a lot that is still sellable, the
                      // good units that are too old to keep, or the whole of an expired lot.
                      ...(order.scrapScope === "DEFECTIVE_UNITS"
                        ? [["Phạm vi hủy", "Hủy hàng lỗi · phần còn lại của lô vẫn bán được"]]
                        : order.scrapScope === "SELLABLE_UNITS"
                          ? [["Phạm vi hủy", "Hủy hàng tồn lâu ngày · phần còn lại của lô vẫn bán được"]]
                          : []),
                      // The detail only exists for the causes that mean physical damage.
                      ...(order.causeDetail ? [["Chi tiết hư hỏng", order.causeDetail]] : []),

                      // F10: gia von chi Owner (co `finance.read`) moi xem.
                      ...(can("finance.read") ? [["Giá vốn / sản phẩm", formatMoney(order.unitCost)]] : []),
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="font-semibold text-slate-900">{value}</dd>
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
                        <dd className="font-semibold text-slate-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Ảnh bằng chứng ({order.images.length})</CardTitle></CardHeader>
                <CardContent>
                  <ScrapGallery
                    images={order.images}
                    onImageError={() => void refreshQuietly()}
                  />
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
