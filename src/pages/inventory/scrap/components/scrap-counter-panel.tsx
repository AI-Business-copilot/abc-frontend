import { Plus, X } from "lucide-react";
import { useRef, useState } from "react";

import { scrapApi } from "@/api/scrap";
import { LotBarcodeScannerModal } from "@/components/barcode/lot-barcode-scanner-modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useFilePreviews } from "@/hooks/use-file-previews";
import { useStaffMembers } from "@/pages/inventory/audit/audit-rows";
import { ALLOWED_SCRAP_IMAGE_TYPES, MAX_SCRAP_IMAGE_BYTES, MAX_SCRAP_IMAGES, type ScrapOrderDetail } from "@/types/scrap";
import { scrapCounterTileLabel } from "./scrap-counter-card";

const inputClass =
  "h-11 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100 disabled:opacity-50";

const agreementLabel: Record<string, string> = {
  SINGLE: "Chưa có người đếm thứ hai",
  NOT_STARTED: "Chưa đếm",
  PENDING: "Đang chờ số đếm thứ hai",
  AGREED: "Hai số khớp nhau",
  CONFLICT: "Hai số lệch nhau",
};

export function ScrapCounterPanel({
  order,
  currentUserId,
  isOwner,
  isStaff,
  canCreate,
  onChanged,
}: {
  order: ScrapOrderDetail;
  currentUserId?: string | null;
  isOwner: boolean;
  isStaff: boolean;
  canCreate: boolean;
  onChanged: (message: string) => void;
}) {
  const { members, loading: membersLoading } = useStaffMembers();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countHint = order.countHint;
  const fromAudit = Boolean(order.fromAudit || countHint?.fromAudit || (countHint && countHint.damagedFromAudit > 0));
  // The second counter counts the same source as the order: the audit-broken units for an
  // audit order, otherwise the sellable units on the shelf. These units are independent of
  // the creator's number.
  const sourceMax = countHint
    ? fromAudit
      ? countHint.damagedFromAudit
      : countHint.maxSellable
    : (order.maxCountable ?? undefined);
  // The audit pool is the only source that can suggest a real number. Otherwise the counter is
  // hinted 1, even when the shelf holds more, because the number is their own count.
  const suggestedCount = fromAudit && sourceMax !== undefined ? Math.max(1, sourceMax) : 1;
  const [countedQty, setCountedQty] = useState(String(suggestedCount));
  const [countFiles, setCountFiles] = useState<File[]>([]);
  const countFileInput = useRef<HTMLInputElement>(null);
  const countPreviews = useFilePreviews(countFiles);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [declineNote, setDeclineNote] = useState("");
  const [showDecline, setShowDecline] = useState(false);
  const [pickId, setPickId] = useState("");
  /** True while the scanner modal is open. */
  const [scanning, setScanning] = useState(false);
  /** True while the scanned code is being looked up. */
  const [checking, setChecking] = useState(false);
  /** The code of the label the staff scanned, once it matched this order's lot. */
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  /** The message shown when the scanned code does not belong to this order's lot. */
  const [scanError, setScanError] = useState<string | null>(null);

  const pending = order.status === "PENDING";
  const isCreator = Boolean(currentUserId && order.createdBy === currentUserId);
  const isAssigned = Boolean(currentUserId && order.secondCounterUserId === currentUserId);
  const myCount = order.counts?.find((c) => c.counterUserId === currentUserId);
  // The creator's count row is written first when the order is created, so `counts[0]` is theirs,
  // never the second counter's. Pick the second counter's row by assignee (legacy rows had none).
  const secondCount = [...(order.counts ?? [])].reverse().find((c) =>
    c.counterUserId ? c.counterUserId === order.secondCounterUserId : Boolean(c.submittedAt),
  );
  const agreement = order.countAgreement ?? null;
  // Both counters have sent their numbers, so there is nothing left to hand out.
  const bothCounted = agreement === "AGREED" || agreement === "CONFLICT";
  const canCount = pending && isStaff && canCreate && isAssigned && order.secondCounterStatus === "ACCEPTED" && !myCount?.submittedAt;
  const canRespond = pending && isStaff && isAssigned && order.secondCounterStatus === "PENDING";

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged(ok);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const addCountFiles = (list: FileList | null) => {
    const chosen = list ? Array.from(list) : [];
    if (countFileInput.current) countFileInput.current.value = "";
    if (chosen.length === 0) return;
    if (countFiles.length + chosen.length > MAX_SCRAP_IMAGES) { setError(`Mỗi lần đếm có tối đa ${MAX_SCRAP_IMAGES} ảnh.`); return; }
    for (const file of chosen) {
      if (!ALLOWED_SCRAP_IMAGE_TYPES.includes(file.type)) { setError(`"${file.name}" không hợp lệ. Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.`); return; }
      if (file.size > MAX_SCRAP_IMAGE_BYTES) { setError(`"${file.name}" lớn hơn 5 MB.`); return; }
    }
    setError(null);
    setCountFiles((current) => [...current, ...chosen]);
  };

  /**
   * Looks the scanned code up and checks that it names this order's lot item. The counter stands
   * in front of the goods, so a code that belongs to another lot stops the count.
   */
  const handleScan = async (code: string) => {
    setScanning(false);
    setChecking(true);
    setScanError(null);
    try {
      const scanned = await scrapApi.getLotItemByBarcode(code);
      if (scanned.lotItemId !== order.lotItemId) {
        setScannedCode(null);
        setScanError(
          `Tem này thuộc lô ${scanned.lotNumber} (${scanned.sku}), không phải lô của phiếu hủy. Vui lòng quét đúng tem.`,
        );
      } else {
        setScannedCode(code.trim());
      }
    } catch (err) {
      setScannedCode(null);
      setScanError(err instanceof Error ? err.message : "Không tìm thấy tem này.");
    } finally {
      setChecking(false);
    }
  };

  const submitCount = () => {
    const qty = Number(countedQty);
    if (!Number.isInteger(qty) || qty < 1) { setError("Số lượng đếm phải là số nguyên từ 1 trở lên."); return; }
    if (sourceMax !== undefined && qty > sourceMax) {
      setError(`Số đếm không được vượt quá ${sourceMax} đơn vị ${fromAudit ? "hàng lỗi từ kiểm kê" : "hàng đang bán được"}.`);
      return;
    }
    if (countFiles.length === 0) { setError("Vui lòng thêm ít nhất một ảnh bằng chứng khi gửi số đếm."); return; }
    if (!scannedCode) { setError("Vui lòng quét tem của lô trước khi gửi số đếm."); return; }
    void run(async () => {
      await scrapApi.recordScrapCount(order.id, {
        countedQty: fromAudit ? 0 : qty,
        countedDamagedQty: fromAudit ? qty : 0,
        note: note.trim() || undefined,
        images: countFiles,
        scannedBarcode: scannedCode,
      });
      setCountedQty("");
      setNote("");
      setCountFiles([]);
      setScannedCode(null);
    }, "Đã gửi số đếm thứ hai.");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Hai người kiểm kê độc lập
          {isOwner && agreement && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{agreementLabel[agreement] ?? agreement}</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {error && <Alert variant="destructive">{error}</Alert>}

        {(() => {
          const hideOther = !isOwner && order.status !== "COMPLETED";
          const hideCreator = hideOther && currentUserId !== order.createdBy;
          const hideSecond = hideOther && currentUserId !== order.secondCounterUserId;
          return (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-medium text-slate-700">Người lập phiếu</p>
            <p className="text-slate-900">{hideCreator ? "—" : (order.createdByUser?.fullName ?? "—")}</p>
            {isOwner && (
              <p className="mt-1 text-slate-600">
                Số đếm của người thứ nhất: <b>{order.scrapQty ?? "—"}</b>
              </p>
            )}
            {!isOwner && isCreator && myCount && <p className="mt-1 text-slate-600">Số của bạn: <b>{myCount.countedQty + myCount.countedDamagedQty}</b></p>}
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-medium text-slate-700">Người kiểm kê thứ hai</p>
            <p className="text-slate-900">{hideSecond ? "—" : (order.secondCounterUser?.fullName ?? "Chưa giao")}</p>
            {!hideSecond && (
              <p className="mt-1 text-slate-600">
                Trạng thái: {order.secondCounterStatus === "ACCEPTED" ? "Đã nhận việc" : order.secondCounterStatus === "DECLINED" ? "Đã từ chối" : "Chờ nhận việc"}
              </p>
            )}
            {!hideSecond && order.secondCounterNote && <p className="mt-1 text-slate-500">Lý do từ chối: {order.secondCounterNote}</p>}
            {isOwner && (
              <p className="mt-1 text-slate-600">
                Số đếm của người thứ hai: <b>{secondCount?.submittedAt ? secondCount.countedQty + secondCount.countedDamagedQty : "— (chưa gửi)"}</b>
              </p>
            )}
            {!isOwner && !isCreator && myCount && <p className="mt-1 text-slate-600">Số của bạn: <b>{myCount.countedQty + myCount.countedDamagedQty}</b></p>}
          </div>
        </div>
          );
        })()}

        {(isOwner || isCreator) && pending && !bothCounted &&
          (isOwner
            ? (!order.secondCounterUserId || order.secondCounterStatus === "PENDING")
            : !order.secondCounterUserId) && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="second-counter-pick">
                {order.secondCounterUserId ? "Gán lại người kiểm kê thứ hai" : "Gán người kiểm kê thứ hai"}
              </label>
              <select className={inputClass} disabled={busy || membersLoading} id="second-counter-pick" onChange={(e) => setPickId(e.target.value)} value={pickId}>
                <option value="">— Chọn nhân viên —</option>
                {members.filter((m) =>
                  m.user.id !== order.createdBy &&
                  m.user.id !== currentUserId &&
                  m.user.id !== order.secondCounterUserId,
                ).map((m) => (
                  <option key={m.user.id} value={m.user.id}>{m.user.fullName} ({m.user.email})</option>
                ))}
              </select>
            </div>
            <Button disabled={busy || !pickId} onClick={() => void run(() => scrapApi.assignScrapSecondCounter(order.id, pickId), order.secondCounterUserId ? "Đã giao việc đếm thứ hai cho người khác, đang chờ xác nhận." : "Đã giao việc đếm thứ hai, đang chờ người được giao xác nhận.")} type="button" variant="outline">
              {busy && <Spinner className="h-4 w-4" />}{order.secondCounterUserId ? "Gán lại" : "Gán người đếm thứ hai"}
            </Button>
          </div>
        )}

        {canRespond && !showDecline && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void run(() => scrapApi.respondScrapSecondCounter(order.id, { action: "accept" }), "Đã nhận việc đếm thứ hai.")} type="button">
              {busy && <Spinner className="h-4 w-4" />}Nhận việc
            </Button>
            <Button disabled={busy} onClick={() => setShowDecline(true)} type="button" variant="outline">Từ chối</Button>
          </div>
        )}

        {canRespond && showDecline && (
          <div className="space-y-2">
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="decline-reason">Lý do từ chối</label>
            <textarea className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100" id="decline-reason" maxLength={100} onChange={(e) => setDeclineNote(e.target.value)} rows={2} value={declineNote} />
            <div className="flex gap-2">
              <Button
                disabled={busy || !declineNote.trim()}
                onClick={() => void run(() => scrapApi.respondScrapSecondCounter(order.id, { action: "decline", note: declineNote.trim() }), "Đã từ chối việc đếm thứ hai.")}
                type="button"
                variant="destructive"
              >
                {busy && <Spinner className="h-4 w-4" />}Từ chối việc
              </Button>
              <Button disabled={busy} onClick={() => setShowDecline(false)} type="button" variant="outline">Quay lại</Button>
            </div>
          </div>
        )}

        {!canCount && myCount?.submittedAt && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">Đã gửi số đếm - không thể đếm lại hay thêm ảnh. Chủ cửa hàng chỉ có thể giao lại việc đếm cho người khác.</p>
        )}

        {canCount && (
          <div className="grid gap-3 sm:grid-cols-2">
            <p className="sm:col-span-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Loại hàng hủy: <b>{scrapCounterTileLabel(order)}</b>
            </p>
            <div className="sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700">Tem của lô *</span>
              <Button disabled={busy || checking} onClick={() => setScanning(true)} type="button" variant="outline">
                {checking && <Spinner className="h-4 w-4" />}
                {scannedCode ? "Quét lại" : "Quét tem lot"}
              </Button>
              {scannedCode && (
                <p className="mt-1 text-xs text-emerald-700">
                  Đã quét đúng tem: {scannedCode} · {order.variant?.sku}
                </p>
              )}
              {scanError && <p className="mt-1 text-xs text-rose-600">{scanError}</p>}
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700" htmlFor="count-qty">
                {fromAudit ? "Số hàng lỗi từ kiểm kê bạn đếm được" : "Số hàng đang bán được bạn đếm được"}
              </label>
              <input className={inputClass} id="count-qty" max={sourceMax} min={1} onChange={(e) => {
                const raw = e.target.value;
                if (sourceMax !== undefined && raw !== "" && Number(raw) > sourceMax) { setCountedQty(String(sourceMax)); return; }
                setCountedQty(raw);
              }} placeholder={String(suggestedCount)} step={1} type="number" value={countedQty} />
              {sourceMax !== undefined && (
                <p className="mt-1 text-xs text-slate-500">
                  {fromAudit
                    ? `Chỉ đếm hàng lỗi từ kiểm kê trong lô này (tối đa ${sourceMax}). Không trừ vào ${countHint?.maxSellable ?? 0} hàng đang bán được.`
                    : `Chỉ đếm hàng đang bán được (tối đa ${sourceMax}). ${countHint && countHint.damagedFromAudit > 0 ? `Lô còn ${countHint.damagedFromAudit} hàng lỗi từ kiểm kê; muốn hủy chúng thì phiếu đó phải lập riêng.` : ""}`}
                  <span className="block text-slate-400">Số gợi ý từ tồn lô; bạn vẫn có thể đếm và sửa lại.</span>
                </p>
              )}
              {showNote ? (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-medium text-slate-700" htmlFor="count-note">Ghi chú</label>
                    <button
                      aria-label="Bỏ ghi chú"
                      className="text-slate-500 hover:text-slate-700 disabled:opacity-50"
                      disabled={busy}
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
                    className="h-11 w-full resize-none rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100 disabled:opacity-50"
                    disabled={busy}
                    id="count-note"
                    maxLength={100}
                    onChange={(e) => setNote(e.target.value)}
                    rows={1}
                    value={note}
                  />
                </div>
              ) : (
                <button
                  className="mt-3 inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => setShowNote(true)}
                  type="button"
                >
                  <Plus className="h-4 w-4" />
                  Thêm ghi chú
                </button>
              )}
            </div>
            <div>
              <span className="mb-1 block font-medium text-slate-700">Ảnh bằng chứng *</span>
              <input accept={ALLOWED_SCRAP_IMAGE_TYPES.join(",")} aria-label="Chọn ảnh bằng chứng" className="hidden" multiple onChange={(e) => addCountFiles(e.target.files)} ref={countFileInput} type="file" />
              <Button disabled={busy || countFiles.length >= MAX_SCRAP_IMAGES} onClick={() => countFileInput.current?.click()} type="button" variant="outline">
                {countFiles.length}/{MAX_SCRAP_IMAGES} ảnh · Thêm ảnh
              </Button>
              {countFiles.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {countFiles.map((file, index) => (
                    <li className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-50" key={`${file.name}-${file.lastModified}-${index}`}>
                      {countPreviews[index] && <img alt={file.name} className="h-full w-full object-cover" src={countPreviews[index]} />}
                      <button aria-label={`Bỏ ảnh ${file.name}`} className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-[12px] font-bold text-white hover:bg-black/80 disabled:opacity-50" disabled={busy} onClick={() => setCountFiles((current) => current.filter((_, i) => i !== index))} type="button">×</button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-xs text-slate-500">JPEG, PNG, WebP · tối đa 5 MB/ảnh. Bắt buộc có ít nhất một ảnh, giống người lập phiếu.</p>
            </div>
            <div className="sm:col-span-2">
              <Button disabled={busy || countedQty === "" || countFiles.length === 0 || !scannedCode} onClick={submitCount} type="button">
                {busy && <Spinner className="h-4 w-4" />}Gửi số đếm
              </Button>
              <p className="mt-2 text-xs text-slate-500">Bạn không thấy số đếm của người lập phiếu. Số đếm chỉ gửi được một lần: sau khi gửi không thể sửa số hay thêm ảnh.</p>
            </div>
          </div>
        )}
      </CardContent>
      {scanning && (
        <LotBarcodeScannerModal
          onClose={() => setScanning(false)}
          onScan={(code) => void handleScan(code)}
        />
      )}
    </Card>
  );
}
