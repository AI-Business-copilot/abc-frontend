import { useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ProductImageThumb } from '../../../components/product-image-thumb';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Alert } from '../../../components/ui/alert';
import { Spinner } from '../../../components/ui/spinner';
import { ItemCounter } from './components/item-counter';
import { DiscrepancyForm } from './components/discrepancy-form';
import { LotSection, type LotSelection } from './components/lot-section';
import { LotBarcodeScannerModal } from '@/components/barcode/lot-barcode-scanner-modal';
import { AuditCountPhotoPicker } from './components/audit-count-photo-picker';
import { CatalogHeader } from '../../products/catalog-header';
import { Icon } from '../../products/ui-icon';
import { auditApi } from '../../../api/audit';
import { usePermissions } from '../../../hooks/use-permissions';
import type { ScannedLotItem, StockAuditItem } from '../../../types/audit';
import { shelfLocationText } from '../../../types/shelf';

/** Counts one audit item. Opened from the "Count" button on an item in the audit detail page. */
export function AuditCountPage() {
  const { auditId } = useParams<{ auditId: string }>();
  const [searchParams] = useSearchParams();
  const itemId = searchParams.get('itemId');
  const navigate = useNavigate();
  const { isOwner } = usePermissions();
  const [keyword, setKeyword] = useState('');

  const [item, setItem] = useState<StockAuditItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [countedQty, setCountedQty] = useState(0);
  const [countedDamagedQty, setCountedDamagedQty] = useState(0);
  const [systemQty, setSystemQty] = useState(0);
  const [lotSelection, setLotSelection] = useState<LotSelection | undefined>(undefined);
  const [discrepancyReason, setDiscrepancyReason] = useState<string | null>(null);
  /** The evidence photos of the broken goods, sent with the count. */
  const [photos, setPhotos] = useState<File[]>([]);
  /** True when the entered lot dates are out of order (manufacturing date after expiry). */
  const [dateOrderInvalid, setDateOrderInvalid] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /** True while the scanner modal is open. */
  const [scanning, setScanning] = useState(false);
  /** True while the scanned code is being looked up. */
  const [lookuping, setLookuping] = useState(false);
  /** The message shown after a scan: null when nothing was scanned yet. */
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  /** True when the scanned label does not belong to the row being counted. */
  const [scanMismatch, setScanMismatch] = useState(false);
  /**
   * The lot item the scanned label points at. The count is only sent when this is the lot of the
   * row, so a label of another lot can never be counted as this one.
   */
  const [scannedLotItemId, setScannedLotItemId] = useState<string | null>(null);
  /** The code of the scanned label, so the employee sees what was read. */
  const [scannedBarcode, setScannedBarcode] = useState<string | null>(null);

  const backToAudit = (message?: string) =>
    navigate(`/inventory/audit/${auditId}`, message ? { state: { message } } : undefined);

  useEffect(() => {
    if (!auditId || !itemId) {
      setLoading(false);
      setLoadError('Chưa chọn dòng kiểm kê. Hãy mở một dòng trong đợt kiểm kê và bấm Đếm.');
      return;
    }

    // The owner does not count: the two counters count, the owner reviews and resolves.
    if (isOwner) {
      setLoading(false);
      setLoadError('Chủ cửa hàng không đếm hộ. Hai người kiểm kê phải tự đếm dòng này.');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setLoadError(null);
        const loaded = await auditApi.getAuditItem(auditId, itemId);
        if (cancelled) return;
        setItem(loaded);
        // Điền sẵn tồn của lô vào ô đếm, nhân viên chỉ cần đếm rồi điều chỉnh.
        // Chỉ điền khi dòng chưa lưu lần nào; lý do chênh lệch là tùy chọn.
        // Với hai người kiểm kê, chỉ số của chính người đang đếm được dùng: người kia không được
        // thấy số của mình và người này cũng không thấy số của người kia.
        const ownCount = loaded.counts?.[0];
        const ownQty = ownCount?.countedQty ?? loaded.countedQty;
        const ownDamagedQty = ownCount?.countedDamagedQty ?? loaded.countedDamagedQty ?? 0;
        const ownReason = ownCount?.discrepancyReason ?? loaded.discrepancyReason;
        // Dòng bị trả lại thì phải đếm lại từ đầu: số cũ đã bị chủ từ chối nên không được
        // điền vào ô. Ô đếm phải về đúng tồn của lô trong hệ thống.
        const wasRejected = Boolean(loaded.rejectionReason);
        const isFreshRow = !ownReason && ownQty === 0;
        setCountedQty(wasRejected || isFreshRow ? loaded.snapshotQty : ownQty);
        setCountedDamagedQty(wasRejected ? 0 : ownDamagedQty);
        setSystemQty(loaded.snapshotQty);
        setLotSelection(undefined);
        // Lý do cũ mô tả lần đếm đã bị trả lại, nên nó không còn đúng với số trên màn hình.
        setDiscrepancyReason(wasRejected ? null : ownReason || null);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Không tải được dòng kiểm kê');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auditId, itemId, isOwner]);

  const handleLotChange = (selection: LotSelection, qty: number) => {
    setLotSelection(selection);
    setSystemQty(qty);
  };

  /**
   * Looks the scanned label up and compares it with the row being counted.
   *
   * The label holds the code of one lot item, which is exactly what an audit row points at. So a
   * scan tells the employee whether the goods in front of them are the goods this row counts.
   *
   * A label of another lot does not stop the counting: the employee still counts and corrects the
   * dates. It only stops the count from being sent, so a wrong label cannot be filed as this row.
   */
  const handleScan = async (code: string) => {
    const current = item;
    if (!current) return;

    setLookuping(true);
    setScanNotice(null);
    try {
      const lot: ScannedLotItem = await auditApi.getLotItemByBarcode(code);
      setScannedBarcode(lot.barcode ?? code);

      if (lot.isScrapped) {
        setScannedLotItemId(null);
        setScanMismatch(true);
        setScanNotice('Lô hàng này đã bị hủy nên không thể kiểm kê.');
        return;
      }
      if (lot.isQuarantined) {
        setScannedLotItemId(null);
        setScanMismatch(true);
        setScanNotice('Lô hàng này đang cách ly nên không thể kiểm kê.');
        return;
      }
      if (lot.hasOpenScrapOrder) {
        setScannedLotItemId(null);
        setScanMismatch(true);
        setScanNotice('Lô hàng này đang có phiếu hủy chờ duyệt nên không thể kiểm kê.');
        return;
      }

      if (lot.lotItemId === current.lotItemId) {
        setScannedLotItemId(lot.lotItemId);
        setScanMismatch(false);
        setScanNotice(`Đúng tem: ${lot.sku} • Lô ${lot.lotNumber}`);
        return;
      }

      // A row without a lot has nothing to compare the label with, so the label is only read for
      // information and the count is not held back.
      if (!current.lotItemId) {
        setScannedLotItemId(null);
        setScanMismatch(false);
        setScanNotice(
          `Tem: ${lot.sku} • Lô ${lot.lotNumber}. Dòng này chưa được gán lô nên không đối chiếu được.`,
        );
        return;
      }

      // The label is a real lot of this shop, but not the lot this row counts. The two kinds of
      // mismatch are told apart: another SKU is the wrong goods, the same SKU in another batch is
      // the wrong lot, which is the one that mixes the stock up.
      setScannedLotItemId(null);
      setScanMismatch(true);
      setScanNotice(
        lot.variantId === current.variantId
          ? `Cảnh báo: tem thuộc lô khác của cùng SKU này (Lô ${lot.lotNumber}). ` +
            `Dùng tem của lô ${current.lotNumber}.`
          : `Tem này thuộc SKU khác (${lot.sku} • Lô ${lot.lotNumber}). ` +
            `Dùng tem của dòng này: ${current.sku} • Lô ${current.lotNumber}.`,
      );
    } catch (err) {
      setScannedLotItemId(null);
      setScanMismatch(true);
      setScannedBarcode(code);
      setScanNotice(err instanceof Error ? err.message : `Không tìm thấy lô hàng với mã "${code}".`);
    } finally {
      setLookuping(false);
    }
  };

  /**
   * True when the count may be sent.
   *
   * A row with a lot must have had its label scanned first, so a label of another lot can never
   * be counted as this one. A row without a lot has nothing to compare, so it is free.
   * The dates must also make sense: a manufacturing date after the expiry is never accepted.
   */
  const canSubmit = (!item?.lotItemId || scannedLotItemId === item.lotItemId) && !dateOrderInvalid;

  /** Save the count and lot choice. Returns false (and shows an error) when validation fails. */
  const saveCurrent = async (): Promise<boolean> => {
    if (!item || !auditId) return false;

    if (dateOrderInvalid) {
      setSubmitError('Ngày sản xuất không được sau hạn sử dụng.');
      return false;
    }

    // The written reason is optional; photo evidence is still mandatory.

    // Every count is the evidence of the row, so it must carry at least one photo. The photos
    // are cleared after each save, so this always asks for a fresh one.
    if (photos.length === 0) {
      setSubmitError('Bắt buộc có ít nhất một ảnh bằng chứng.');
      return false;
    }

    const updated = await auditApi.updateCount(
      auditId,
      item.id,
      {
        countedQty,
        countedDamagedQty,
        discrepancyReason: discrepancyReason?.trim() || null,
        ...lotSelection,
      },
      photos,
    );
    setItem(updated);
    // The photos are stored with the count now, so they must not be sent again.
    setPhotos([]);
    return true;
  };

  const handleSubmit = async () => {
    if (!item || !auditId) return;
    try {
      setSaving(true);
      setSubmitError(null);
      // A row with a lot may only be sent once its own label was scanned, so a label of another
      // lot can never be filed as this row. A row without a lot has nothing to compare.
      if (!canSubmit) {
        setSubmitError(
          'Bạn chưa quét đúng tem của dòng này. Hãy quét tem có mã lô đúng với dòng đang đếm trước khi gửi.',
        );
        return;
      }
      // Save first so the chosen lot and count are what gets submitted
      if (!(await saveCurrent())) return;
      await auditApi.submitAuditItem(auditId, item.id);
      backToAudit(`${item.sku} đã được gửi duyệt`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Không gửi duyệt được dòng kiểm kê');
    } finally {
      setSaving(false);
    }
  };

  const editable = item?.itemStatus === 'IN_PROGRESS';

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="stock-audit" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />
      <main className="mx-auto max-w-[1580px] space-y-6 px-5 py-5">
      <div className="flex items-center gap-4">
        <Button variant="outline" onClick={() => backToAudit()}>
          ← Quay lại kiểm kê
        </Button>
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Đếm hàng</h1>
          <p className="text-gray-600 mt-1">Ghi nhận số lượng thực đếm cho dòng kiểm kê này</p>
        </div>
      </div>

      {loadError && (
        <Alert className="bg-red-50 border-red-200 text-red-700">{loadError}</Alert>
      )}

      {submitError && (
        <Alert className="bg-red-50 border-red-200 text-red-700">{submitError}</Alert>
      )}

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Spinner />
        </div>
      )}

      {item && !loading && (
        <Card className="p-6">
          <div className="mb-6 flex items-center gap-4">
            <ProductImageThumb imageUrl={item.imageUrl} alt={item.productName} size={80} />
            <div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{item.productName}</h2>
              <p className="text-gray-600">SKU: {item.sku}</p>
              {item.attributeText && <p className="text-gray-600">{item.attributeText}</p>}
              {/* Where the goods sit, so the counter knows which shelf to walk to. */}
              {item.shelfCell && (
                <p className="mt-1 text-sm font-medium text-slate-700">
                  Ô kệ: {shelfLocationText(item.shelfCell)}
                </p>
              )}
            </div>
          </div>

          {editable && item.rejectionReason && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-900">
                Bị trả lại để đếm lại{item.rejectedBy ? ` bởi ${item.rejectedBy.name}` : ''}
              </p>
              <p className="text-sm text-red-800 mt-1 whitespace-pre-wrap">{item.rejectionReason}</p>
            </div>
          )}

          {!editable && (
            <Alert className="mb-4 bg-amber-50 border-amber-200 text-amber-800">
              Dòng kiểm kê không còn ở trạng thái đang thực hiện nên không thể sửa.
            </Alert>
          )}

          <div className="space-y-6 bg-gray-50 p-6 rounded-lg">
            {/* F07: the label of the goods carries the code of one lot item, so a scan tells the
            employee whether the goods in front of them are the goods this row counts. */}
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving || lookuping || scanning}
                onClick={() => {
                  setScanNotice(null);
                  setScanning(true);
                }}
              >
                <Icon name="qr_code_scanner" className="mr-1 text-[16px]" />
                {lookuping ? 'Đang tra cứu mã lô...' : 'Quét mã lô'}
              </Button>
              {scanNotice && (
                <p
                  className={[
                    'mt-2 rounded-md border px-2 py-1 text-xs',
                    scanMismatch
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                  ].join(' ')}
                >
                  {scanNotice}
                </p>
              )}
              {scannedBarcode && (
                <p className="mt-1 text-[12px] text-gray-500">Mã lô đã quét: {scannedBarcode}</p>
              )}
            </div>

            <LotSection
              item={item}
              industryType={item?.industryType}
              disabled={saving || !editable}
              onChange={handleLotChange}
              onDateOrderChange={setDateOrderInvalid}
            />

            <ItemCounter
              snapshotQty={systemQty}
              initialCountedQty={countedQty}
              initialCountedDamagedQty={countedDamagedQty}
              onCountChange={setCountedQty}
              onDamagedCountChange={setCountedDamagedQty}
              disabled={saving || !editable}
            />

            <DiscrepancyForm
              diffQty={countedQty - systemQty}
              initialReason={discrepancyReason}
              onReasonChange={setDiscrepancyReason}
              disabled={saving || !editable}
            />

            <div className="border-t border-gray-200 pt-4">
              <AuditCountPhotoPicker
                disabled={saving || !editable}
                files={photos}
                onChange={setPhotos}
              />
            </div>
          </div>

          {editable && (
            <div className="flex gap-3 mt-6">
              <Button onClick={() => backToAudit()} variant="outline" disabled={saving}>
                Hủy
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={saving || !canSubmit}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                Gửi duyệt
              </Button>
            </div>
          )}
          {editable && item.lotItemId && !canSubmit && (
            <p className="mt-2 text-center text-xs text-amber-700">
              Phải quét đúng tem của dòng này trước khi gửi số đếm.
            </p>
          )}
        </Card>
      )}

      {scanning && (
        <LotBarcodeScannerModal
          onClose={() => setScanning(false)}
          onScan={(code) => {
            setScanning(false);
            void handleScan(code);
          }}
        />
      )}

      <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
        <p className="font-semibold mb-2">Hướng dẫn kiểm kê:</p>
        <ul className="list-disc list-inside space-y-1 text-xs">
          <li>Đếm số lượng thực tế trên kệ</li>
          <li>Mọi dòng kiểm kê đều phải nhập lý do</li>
          <li>Có thể lưu và quay lại trước khi gửi duyệt</li>
          <li>Sau khi gửi, chủ cửa hàng sẽ xem và phê duyệt</li>
        </ul>
      </div>
      </main>
    </div>
  );
}
