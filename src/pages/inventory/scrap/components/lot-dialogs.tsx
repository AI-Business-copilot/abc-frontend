import { useRef, useState } from "react";

import { scrapApi } from "@/api/scrap";
import { LotBarcodeScannerModal } from "@/components/barcode/lot-barcode-scanner-modal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useFilePreviews } from "@/hooks/use-file-previews";
import {
  ALLOWED_SCRAP_IMAGE_TYPES,
  MAX_SCRAP_IMAGES,
  MAX_SCRAP_IMAGE_BYTES,
  scrapOrderBlocksNew,
  scrapStatusText,
  type DisposalMethod,
  type ExpiringLot,
  type ScrapCauseCode,
} from "@/types/scrap";
import { DisposalFields, validateDisposalFields } from "./disposal-fields";
import { Modal } from "./scrap-ui";

export function lotStock(lot: ExpiringLot) {
  return lot.onHand + lot.damaged;
}

/**
 * Staff open a scrap order for an expired lot. The evidence photos (1-10) are sent with the create request
 * and cannot be added or removed afterward. Creating the order quarantines the whole lot on its own.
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
  const max = lotStock(lot);
  const [causeCode, setCauseCode] = useState<ScrapCauseCode | "">("");
  const [disposalMethod, setDisposalMethod] = useState<DisposalMethod | "">("");
  const [disposalLocation, setDisposalLocation] = useState("");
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
    const disposal = validateDisposalFields(causeCode, disposalMethod, disposalLocation);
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
    setSubmitting(true);
    setError(null);
    try {
      const order = await scrapApi.createScrapOrder({
        lotItemId: lot.id,
        causeCode: disposal.causeCode,
        disposalMethod: disposal.disposalMethod,
        disposalLocation: disposal.disposalLocation,
        scannedBarcode: scannedCode,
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
      title="Tạo phiếu hủy hàng"
    >
      <p className="mb-4 text-sm text-slate-600">
        {lot.variant.template.name} · {lot.variant.sku} · lô {lot.lotNumber}
      </p>
      {existingOrder && existingBlocksNew && (
        <Alert className="mb-3" variant="destructive">
          Lô này đã có phiếu hủy {existingOrder.scrapCode} ({scrapStatusText(existingOrder.status)}) đang chờ
          duyệt, nên chưa thể tạo phiếu mới.
        </Alert>
      )}
      {existingOrder && !existingBlocksNew && (
        <Alert className="mb-3">
          Phiếu hủy trước {existingOrder.scrapCode} đã bị xử lý ({scrapStatusText(existingOrder.status)}). Lô
          hàng vẫn đang được cách ly, và bạn có thể tạo một phiếu hủy mới.
        </Alert>
      )}
      {error && <Alert className="mb-3" variant="destructive">{error}</Alert>}
      <p className="mb-3 text-xs text-slate-500">
        Lô hàng sẽ được cách ly toàn bộ ngay khi tạo phiếu.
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
      <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        Số lượng hủy: <b>toàn bộ tồn của lô ({max})</b>. Lô hết hạn nên không chia được, mọi đơn vị
        còn trong lô đều bị hủy.
      </p>
      <DisposalFields
        causeCode={causeCode}
        disabled={submitting}
        disposalLocation={disposalLocation}
        disposalMethod={disposalMethod}
        onCauseCodeChange={setCauseCode}
        onDisposalLocationChange={setDisposalLocation}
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
                  className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-[11px] font-bold text-white hover:bg-black/80 disabled:opacity-50"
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
