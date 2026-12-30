import { Plus, X } from "lucide-react";
import { useState } from "react";

import { scrapApi } from "@/api/scrap";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { REJECTION_REASON_CODES, type RejectionReasonCode, type ScrapOrderDetail } from "@/types/scrap";
import { Modal, formatMoney, rejectionReasonLabel } from "./scrap-ui";
import { useConfirm } from "@/components/common/confirm-provider";

/**
 * Owner-only approve and reject controls. Approve sends the ids of the photos currently on screen;
 * if staff changed the photos in the meantime the server answers 409 and the order is reloaded
 * so the Owner reviews the new set before trying again.
 */
export function OwnerReviewPanel({
  order,
  onFinished,
  onReload,
}: {
  order: ScrapOrderDetail;
  /** Called after a successful approve or reject. */
  onFinished: (message: string) => void;
  /** Reloads the order (used after a 409 so the Owner sees the latest photos). */
  onReload: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reasonCode, setReasonCode] = useState<RejectionReasonCode | "">("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelNote, setCancelNote] = useState("");
  const [showCancelNote, setShowCancelNote] = useState(false);
  const [countSource, setCountSource] = useState<"CREATOR" | "SECOND_COUNTER" | "">("");
  const confirm = useConfirm();

  const noPhotos = order.images.length === 0;
  const noSecondCounter = !order.secondCounterUserId;
  const isConflict = order.countAgreement === "CONFLICT";
  const secondCount = order.counts?.find((count) => count.counterUserId === order.secondCounterUserId);
  const secondCountDone =
    !noSecondCounter &&
    order.secondCounterStatus === "ACCEPTED" &&
    Boolean(secondCount?.submittedAt) &&
    (order.countAgreement === "AGREED" || isConflict);
  const secondCountTotal = secondCount ? secondCount.countedQty + secondCount.countedDamagedQty : null;
  const chosenQty = isConflict && countSource === "SECOND_COUNTER" ? secondCountTotal : order.scrapQty;
  const loss = chosenQty === null ? null : Number(order.unitCost) * chosenQty;
  // A damage order reclassifies its units as broken stock and destroys them in the same step.
  const reclassifies = order.scrapScope === "DEFECTIVE_UNITS";

  const approve = async () => {
    if (chosenQty === null || loss === null) {
      setError("Chưa có số lượng để duyệt. Vui lòng tải lại phiếu và kiểm tra số đếm.");
      return;
    }
    await confirm({
      title: "Duyệt hủy hàng",
      message:
        (reclassifies
          ? `Duyệt ${chosenQty} sản phẩm lỗi? Số này được chuyển sang hàng lỗi của lô và tiêu hủy ngay. Tổn thất ${formatMoney(loss)} được ghi nhận. `
          : `Duyệt hủy ${chosenQty} sản phẩm? Tồn kho sẽ giảm và tổn thất ${formatMoney(loss)} sẽ được ghi nhận. `) +
        (isConflict
          ? `Hai người đếm lệch số (người lập phiếu: ${order.scrapQty}, người đếm thứ hai: ${secondCountTotal ?? "—"}). Phiếu sẽ duyệt theo số của ${countSource === "SECOND_COUNTER" ? "người đếm thứ hai" : "người lập phiếu"}. `
          : "") +
        `Thao tác này không thể hoàn tác.`,
      confirmLabel: "Duyệt hủy hàng",
      variant: "destructive",
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        try {
          await scrapApi.approveScrapOrder(order.id, order.images.map((image) => image.id), isConflict ? (countSource as "CREATOR" | "SECOND_COUNTER") : undefined);
          onFinished(reclassifies ? "Đã duyệt phiếu hủy. Số hàng đã chuyển sang hàng lỗi và tiêu hủy." : "Đã duyệt phiếu hủy. Tồn kho đã được cập nhật.");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Không thể duyệt phiếu hủy.");
          // A 409 usually means the photos changed; reload so the next approval uses what is really there.
          await onReload();
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const reject = async () => {
    if (!reasonCode) {
      setError("Vui lòng chọn lý do từ chối.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await scrapApi.rejectScrapOrder(order.id, { reasonCode, note: note.trim() || undefined });
      setRejecting(false);
      onFinished("Đã từ chối phiếu hủy. Lô hàng vẫn đang được cách ly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể từ chối phiếu hủy.");
      await onReload();
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await scrapApi.cancelScrapOrder(order.id, cancelNote);
      setCancelling(false);
      onFinished("Đã hủy phiếu. Lô hàng vẫn đang được cách ly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể hủy phiếu hủy.");
      await onReload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
      <h3 className="font-semibold text-slate-900">Duyệt phiếu hủy</h3>
      <p className="text-sm text-slate-600">
        Xem kỹ các ảnh bằng chứng bên dưới trước khi quyết định. Số lượng hủy: <b>{chosenQty ?? "—"}</b> · Tổn thất dự kiến: <b>{formatMoney(loss)}</b>.
      </p>
      {order.scannedBarcode && (
        <p className="text-sm text-slate-600">
          Tem đã quét: <b>{order.scannedBarcode}</b>
        </p>
      )}
      {error && <Alert variant="destructive">{error}</Alert>}
      {chosenQty === null && (
        <Alert>Chưa có số lượng để duyệt. Vui lòng tải lại phiếu và kiểm tra số đếm.</Alert>
      )}
      {noPhotos && (
        <Alert>Phiếu chưa có ảnh.</Alert>
      )}
      {!secondCountDone && (
        <Alert>Người kiểm kê thứ hai chưa gửi số đếm. Hãy chờ họ hoàn tất hoặc gán người khác.</Alert>
      )}
      {isConflict && (
        <Alert variant="destructive">
          Hai người đếm lệch số. Chọn số dùng để duyệt, hoặc từ chối phiếu.
          <div className="mt-2 space-y-1">
            <label className="flex items-start gap-2 font-medium">
              <input checked={countSource === "CREATOR"} onChange={() => setCountSource("CREATOR")} type="radio" name="count-source" />
              <span>Số của người lập phiếu: {order.scrapQty}</span>
            </label>
            <label className="flex items-start gap-2 font-medium">
              <input checked={countSource === "SECOND_COUNTER"} onChange={() => setCountSource("SECOND_COUNTER")} type="radio" name="count-source" />
              <span>Số của người đếm thứ hai: {secondCountTotal ?? "—"}</span>
            </label>
          </div>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || noPhotos || !secondCountDone || chosenQty === null || (isConflict && !countSource)} onClick={() => void approve()} type="button">
          {busy && <Spinner className="h-4 w-4" />}Duyệt hủy hàng
        </Button>
        <Button
          disabled={busy || !secondCountDone}
          onClick={() => {
            setError(null);
            setRejecting(true);
          }}
          type="button"
          variant="destructive"
          title={!secondCountDone ? "Chờ người kiểm kê thứ hai gửi số đếm trước khi từ chối." : undefined}
        >
          Từ chối
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setError(null);
            setCancelling(true);
          }}
          type="button"
          variant="outline"
        >
          Hủy phiếu
        </Button>
      </div>

      {rejecting && (
        <Modal
          busy={busy}
          footer={
            <>
              <Button disabled={busy} onClick={() => setRejecting(false)} type="button" variant="outline">Quay lại</Button>
              <Button disabled={busy || !secondCountDone} onClick={() => void reject()} type="button" variant="destructive">
                {busy && <Spinner className="h-4 w-4" />}Xác nhận từ chối
              </Button>
            </>
          }
          onClose={() => setRejecting(false)}
          title="Từ chối phiếu hủy"
        >
          {error && <Alert className="mb-3" variant="destructive">{error}</Alert>}
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="reject-reason">Lý do</label>
          <select
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100"
            id="reject-reason"
            onChange={(event) => setReasonCode(event.target.value as RejectionReasonCode | "")}
            value={reasonCode}
          >
            <option value="">— Chọn lý do —</option>
            {REJECTION_REASON_CODES.map((code) => (
              <option key={code} value={code}>{rejectionReasonLabel[code]}</option>
            ))}
          </select>
          {showNote ? (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700" htmlFor="reject-note">
                  Ghi chú (không bắt buộc, tối đa 100 ký tự)
                </label>
                <button
                  aria-label="Bỏ ghi chú"
                  className="text-slate-500 hover:text-slate-700"
                  onClick={() => {
                    setNote("");
                    setShowNote(false);
                  }}
                  type="button"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                className="min-h-24 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100"
                id="reject-note"
                maxLength={100}
                onChange={(event) => setNote(event.target.value)}
                value={note}
              />
            </div>
          ) : (
            <button
              className="mt-3 inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              onClick={() => setShowNote(true)}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Thêm ghi chú
            </button>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Từ chối là quyết độc. Lô hàng vẫn đang được cách ly và không thể tạo phiếu hủy mới cho lô này.
          </p>
        </Modal>
      )}

      {cancelling && (
        <Modal
          busy={busy}
          footer={
            <>
              <Button disabled={busy} onClick={() => setCancelling(false)} type="button" variant="outline">Quay lại</Button>
              <Button disabled={busy} onClick={() => void cancel()} type="button" variant="destructive">
                {busy && <Spinner className="h-4 w-4" />}Xác nhận hủy phiếu
              </Button>
            </>
          }
          onClose={() => setCancelling(false)}
          title="Hủy phiếu hủy"
        >
          {error && <Alert className="mb-3" variant="destructive">{error}</Alert>}
          <p className="text-sm text-slate-600">
            Phiếu sẽ bị đóng mà không duyệt và không từ chối. Tồn kho không thay đổi và lô hàng vẫn
            được cách ly. Lô này không thể tạo phiếu hủy mới.
          </p>
          {showCancelNote ? (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700" htmlFor="cancel-note">
                  Ghi chú (không bắt buộc, tối đa 100 ký tự)
                </label>
                <button
                  aria-label="Bỏ ghi chú"
                  className="text-slate-500 hover:text-slate-700"
                  onClick={() => {
                    setCancelNote("");
                    setShowCancelNote(false);
                  }}
                  type="button"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                className="min-h-24 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100"
                id="cancel-note"
                maxLength={100}
                onChange={(event) => setCancelNote(event.target.value)}
                value={cancelNote}
              />
            </div>
          ) : (
            <button
              className="mt-3 inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              onClick={() => setShowCancelNote(true)}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Thêm ghi chú
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
