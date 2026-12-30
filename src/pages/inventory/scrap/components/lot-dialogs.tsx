import { useRef, useState } from "react";

import { scrapApi } from "@/api/scrap";
import { LotBarcodeScannerModal } from "@/components/barcode/lot-barcode-scanner-modal";
import { ProductImageThumb } from "@/components/product-image-thumb";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useFilePreviews } from "@/hooks/use-file-previews";
import {
  ALLOWED_SCRAP_IMAGE_TYPES,
  MAX_SCRAP_IMAGES,
  MAX_SCRAP_IMAGE_BYTES,
  SCRAP_CAUSE_CODES,
  scrapOrderBlocksNew,
  scrapStatusText,
  type DisposalMethod,
  type ExpiringLot,
  type ScrapCauseCode,
} from "@/types/scrap";
import { DisposalFields, validateDisposalFields } from "./disposal-fields";
import { scrapStockTypeLabel } from "./scrap-counter-card";
import { Modal } from "./scrap-ui";

/** The stock of the lot: the units still on the shelf, sellable or broken. Held units are a
 * marker on the sellable units and are never added here: they are already in quantityOnHand. */
export function lotStock(lot: ExpiringLot) {
  return lot.onHand + lot.damaged;
}

/** The most units a scrap order may cover for an expired lot. */
export function lotScrapMax(lot: ExpiringLot) {
  return lotStock(lot);
}

/**
 * The broken units of the lot: the ones that may be scrapped while the rest of the lot stays
 * sellable. Only the broken stock the server already holds counts: the units an order took off
 * the shelf while it waits for the decision are shown as the pending scrap, not as broken yet.
 */
export function brokenStock(lot: ExpiringLot) {
  return lot.damaged;
}

/**
 * The causes that cannot be picked for this lot, with the reason shown next to them.
 *
 * The list of causes is always the full one, so the staff sees every reason; the ones the server
 * would refuse are greyed out with the reason they are closed for this lot.
 */
function disabledCauseCodes(lot: ExpiringLot, expired: boolean) {
  if (expired) {
    // An expired lot is scrapped whole, so only the expiry explains the loss.
    return (["OLD_STOCK", "DAMAGED"] as const).map((code) => ({
      code,
      reason: "lô hàng đã hết hạn",
    }));
  }
  return [
    { code: "EXPIRED" as const, reason: "lô hàng chưa hết hạn" },
    ...(lot.onHand > 0
      ? []
      : [{ code: "OLD_STOCK" as const, reason: "lô không còn hàng đang bán được" }]),
  ];
}

/**
 * Staff open a scrap order for an expired lot. The evidence photos (1-10) are sent with the create request
 * and cannot be added or removed afterward. Creating the order quarantines the whole lot on its own.
 *
 * A lot that is still sellable is opened in the partial mode: the staff state how many units the
 * order covers, so the good units of the lot stay on the shelf.
 */
export function CreateScrapDialog({
  lot,
  onClose,
  onCreated,
}: {
  lot: ExpiringLot;
  onClose: () => void;
  onCreated: (orderId: string) => void;
}) {
  const max = lotScrapMax(lot);
  // An expired lot is scrapped whole; a lot that is still sellable is scrapped in part.
  const expired = lot.calculatedStatus === "UNUSABLE";
  const partial = !expired;
  const [causeCode, setCauseCode] = useState<ScrapCauseCode | "">("");
  const [causeDetail, setCauseDetail] = useState("");
  const [disposalMethod, setDisposalMethod] = useState<DisposalMethod | "">("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** True while the scanner modal is open. */
  const [scanning, setScanning] = useState(false);
  /** True while the scanned code is being looked up. */
  const [checking, setChecking] = useState(false);
  /** The code of the label the staff scanned, once it matched this lot. */
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  /** The message shown when the scanned code does not belong to this lot. */
  const [scanError, setScanError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previews = useFilePreviews(files);

  // A partial order takes exactly one source: the broken units an F07 count recorded, or the
  // units still on the shelf. The mode is decided by the cause; OLD_STOCK is always the shelf.
  const damagedPool = lot.damagedFromAuditAvailable ?? 0;
  const fromAudit = causeCode !== "" && causeCode !== "OLD_STOCK" && damagedPool > 0;
  const pool = fromAudit ? damagedPool : lot.onHand;

  /**
   * The typed number belongs to exactly one source: the F07 units when the cause means damage,
   * otherwise the units on the shelf. The ceiling is checked again on submit.
   */
  const [quantity, setQuantity] = useState(fromAudit ? String(Math.max(1, damagedPool)) : "1");

  // Only a pending order blocks a new one. A rejected or cancelled order is settled, so the lot
  // stays quarantined and any staff member can file a fresh order.
  const existingOrder = lot.scrapOrder;
  const existingBlocksNew = scrapOrderBlocksNew(lot);

  const addFiles = (list: FileList | null) => {
    const chosen = list ? Array.from(list) : [];
    if (fileInput.current) fileInput.current.value = "";
    if (chosen.length === 0) return;

    if (files.length + chosen.length > MAX_SCRAP_IMAGES) {
      setError(`Mỗi phiếu có tối đa ${MAX_SCRAP_IMAGES} ảnh. Bạn chỉ có thể thêm ${MAX_SCRAP_IMAGES - files.length} ảnh nữa.`);
      return;
    }
    for (const file of chosen) {
      if (!ALLOWED_SCRAP_IMAGE_TYPES.includes(file.type)) {
        setError(`"${file.name}" không hợp lệ. Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.`);
        return;
      }
      if (file.size > MAX_SCRAP_IMAGE_BYTES) {
        setError(`"${file.name}" lớn hơn 5 MB.`);
        return;
      }
    }
    setError(null);
    setFiles((current) => [...current, ...chosen]);
  };

  /**
   * Looks the scanned code up and checks that it names this very lot item. The staff scans the
   * label of the goods in front of them, so a code that belongs to another lot stops the order.
   */
  const handleScan = async (code: string) => {
    setScanning(false);
    setChecking(true);
    setScanError(null);
    try {
      const scanned = await scrapApi.getLotItemByBarcode(code);
      if (scanned.lotItemId !== lot.id) {
        setScannedCode(null);
        setScanError(
          `Tem này thuộc lô ${scanned.lotNumber} (${scanned.sku}), không phải lô đang tạo phiếu ` +
          `(${lot.lotNumber} · ${lot.variant.sku}). Vui lòng quét đúng tem.`,
        );
        return;
      }
      setScannedCode(code.trim());
    } catch (err) {
      setScannedCode(null);
      setScanError(
        err instanceof Error ? err.message : "Không tìm thấy lô hàng với mã tem này.",
      );
    } finally {
      setChecking(false);
    }
  };

  const submit = async () => {
    if (existingBlocksNew) {
      setError(
        `Lô này đã có phiếu hủy ${existingOrder?.scrapCode} đang chờ duyệt. ` +
        "Hãy chờ chủ cửa hàng xử lý phiếu đó trước khi tạo phiếu mới.",
      );
      return;
    }
    const disposal = validateDisposalFields(causeCode, disposalMethod, causeDetail);
    if (!disposal.ok) {
      setError(disposal.error);
      return;
    }
    if (files.length === 0) {
      setError("Vui lòng thêm ít nhất một ảnh bằng chứng.");
      return;
    }
    if (!scannedCode) {
      setError("Vui lòng quét tem lô trước khi tạo phiếu.");
      return;
    }
    // A lot that is still sellable is scrapped in part, so the staff state how many. The pool
    // depends on the cause: the broken units plus the units on the shelf for the damage causes,
    // the sellable units for the old goods.
    let scrapQuantity: number | undefined;
    if (partial) {
      if (!/^\d+$/.test(quantity.trim()) || Number(quantity) <= 0) {
        setError("Số lượng hủy phải là số nguyên lớn hơn 0.");
        return;
      }
      if (Number(quantity) > pool) {
        setError(
          fromAudit
            ? `Lô này chỉ có ${damagedPool} đơn vị hàng lỗi từ kiểm kê, nên không thể hủy ${quantity} đơn vị.`
            : `Lô này chỉ còn ${lot.onHand} đơn vị đang bán được, nên không thể hủy ${quantity} đơn vị.`,
        );
        return;
      }
      scrapQuantity = Number(quantity);
    }
    setSubmitting(true);
    setError(null);
    try {
      const order = await scrapApi.createScrapOrder({
        lotItemId: lot.id,
        causeCode: disposal.causeCode,
        causeDetail: disposal.causeDetail ?? undefined,
        disposalMethod: disposal.disposalMethod,
        scannedBarcode: scannedCode,
        quantity: scrapQuantity,
        images: files,
      });
      onCreated(order.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo phiếu hủy.");
      setSubmitting(false);
    }
  };

  return (
    <Modal
      busy={submitting}
      footer={
        <>
          <Button disabled={submitting} onClick={onClose} type="button" variant="outline">Hủy</Button>
          <Button disabled={submitting} onClick={() => void submit()} type="button">
            {submitting && <Spinner className="h-4 w-4" />}Tạo phiếu
          </Button>
        </>
      }
      onClose={onClose}
      size="wide"
      title={partial ? "Tạo phiếu hủy một phần lô" : "Tạo phiếu hủy hàng"}
    >
      <div className="mb-4 flex items-center gap-3">
        <ProductImageThumb imageUrl={lot.variant.template.imageUrl} alt={lot.variant.template.name} size={56} />
        <p className="text-sm text-slate-600">
          {lot.variant.template.name} · {lot.variant.sku} · lô {lot.lotNumber}
        </p>
      </div>
      {existingOrder && existingBlocksNew && (
        <Alert className="mb-3" variant="destructive">
          Lô này đã có phiếu hủy {existingOrder.scrapCode} ({scrapStatusText(existingOrder.status)}) đang chờ
          duyệt, nên chưa thể tạo phiếu mới.
        </Alert>
      )}
      {error && <Alert className="mb-3" variant="destructive">{error}</Alert>}
      <p className="mb-3 text-xs text-slate-500">
        {partial
          ? "Chỉ một phần của lô được ghi vào phiếu; phần còn lại của lô vẫn bán được."
          : "Lô hàng sẽ được cách ly toàn bộ ngay khi tạo phiếu."}
      </p>

      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-slate-700">Tem lô</span>
          <Button
            disabled={submitting || checking}
            onClick={() => setScanning(true)}
            size="sm"
            type="button"
            variant="outline"
          >
            {checking && <Spinner className="h-4 w-4" />}
            {scannedCode ? "Quét lại" : "Quét tem lot"}
          </Button>
        </div>
        {scannedCode ? (
          <p className="mt-2 text-xs text-emerald-700">
            Đã quét đúng tem: {scannedCode} · {lot.variant.sku} · lô {lot.lotNumber}
          </p>
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            Quét tem của lô {lot.lotNumber} để xác nhận đúng hàng trước khi tạo phiếu.
          </p>
        )}
        {scanError && (
          <p className="mt-2 text-xs text-rose-600">{scanError}</p>
        )}
      </div>
      {partial ? (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-sm text-slate-700">
            Loại hàng hủy:{" "}
            <b>
              {scrapStockTypeLabel({
                causeCode: causeCode || null,
                fromAudit,
              })}
            </b>
          </p>
          <label className="block text-sm font-medium text-slate-700" htmlFor="scrap-quantity">
            {fromAudit ? "Số hàng lỗi từ kiểm kê cần hủy" : "Số hàng đang bán được cần hủy"}
          </label>
          <input
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            disabled={submitting}
            id="scrap-quantity"
            max={pool}
            min={1}
            onChange={(event) => setQuantity(event.target.value)}
            step={1}
            type="number"
            value={quantity}
          />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            {fromAudit
              ? `Chỉ hủy hàng lỗi từ kiểm kê trong lô này (tối đa ${damagedPool}). Không trừ vào ${lot.onHand} hàng đang bán được.`
              : `Chỉ hủy hàng đang bán được (tối đa ${lot.onHand}). ${damagedPool > 0 ? `Lô còn ${damagedPool} hàng lỗi từ kiểm kê, nếu muốn hủy thì lập phiếu riêng.` : ""}`}
          </span>
        </div>
      ) : (
        <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          Loại hàng hủy: <b>Hết hạn</b>. Số lượng hủy: <b>toàn bộ tồn của lô ({max})</b>. Lô hết hạn
          nên không chia được, mọi đơn vị còn trong lô đều bị hủy.
        </p>
      )}
      <DisposalFields
        causeCode={causeCode}
        causeCodes={SCRAP_CAUSE_CODES}
        causeDetail={causeDetail}
        disabled={submitting}
        disabledCauseCodes={disabledCauseCodes(lot, expired)}
        disposalMethod={disposalMethod}
        onCauseCodeChange={setCauseCode}
        onCauseDetailChange={setCauseDetail}
        onDisposalMethodChange={setDisposalMethod}
      />

      <div className="mt-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-slate-700">Ảnh bằng chứng</span>
          <span className="text-xs text-slate-500">
            {files.length}/{MAX_SCRAP_IMAGES} ảnh · JPEG, PNG, WebP · tối đa 5 MB
          </span>
        </div>
        <input
          accept={ALLOWED_SCRAP_IMAGE_TYPES.join(",")}
          aria-label="Chọn ảnh bằng chứng"
          className="hidden"
          multiple
          onChange={(event) => addFiles(event.target.files)}
          ref={fileInput}
          type="file"
        />
        <Button
          className="mt-2"
          disabled={submitting || files.length >= MAX_SCRAP_IMAGES}
          onClick={() => fileInput.current?.click()}
          size="sm"
          type="button"
          variant="outline"
        >
          Thêm ảnh
        </Button>
        {files.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {files.map((file, index) => (
              <li
                className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                key={`${file.name}-${file.lastModified}-${index}`}
              >
                {previews[index] && (
                  <img
                    alt={file.name}
                    className="h-full w-full object-cover"
                    src={previews[index]}
                  />
                )}
                <button
                  aria-label={`Bỏ ảnh ${file.name}`}
                  className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-[12px] font-bold text-white hover:bg-black/80 disabled:opacity-50"
                  disabled={submitting}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  type="button"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {scanning && (
        <LotBarcodeScannerModal
          onClose={() => setScanning(false)}
          onScan={(code) => void handleScan(code)}
        />
      )}
    </Modal>
  );
}
