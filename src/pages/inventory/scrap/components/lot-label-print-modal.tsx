import { useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { QrSvg } from "@/components/barcode/qr-svg";
import { Icon } from "@/pages/products/ui-icon";

/** One lot item to print a label for. */
export interface PrintableLotItem {
  /** The lot item id. It is the key of the label. */
  id: string;
  /** The code printed on the label, like LI-2026-00001. */
  barcode: string | null;
  /** The batch the lot item belongs to. */
  lotNumber: string;
  expirationDate: string;
  /** The product name and the SKU of the goods in this lot item. */
  productName: string;
  sku: string;
  attributeText?: string;
}

interface LotLabelPrintModalProps {
  shopName?: string;
  lots: PrintableLotItem[];
  onClose: () => void;
}

type LabelSize = "50x30" | "35x22" | "a4";

/**
 * The label printed on the goods of a lot item.
 *
 * The QR holds the code of the lot item and nothing else. Scanning it names one lot item, which
 * is exactly what a stock audit row needs, so the staff do not have to pick the SKU by hand.
 */
export function LotLabelPrintModal({
  shopName = "CỬA HÀNG ERP",
  lots,
  onClose,
}: LotLabelPrintModalProps) {
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const lot of lots) {
      init[lot.id] = 1;
    }
    return init;
  });

  const [labelSize, setLabelSize] = useState<LabelSize>("50x30");
  const [a4Orientation, setA4Orientation] = useState<"portrait" | "landscape">("landscape");

  const updateQuantity = (id: string, qty: number) => {
    setQuantities((prev) => ({
      ...prev,
      [id]: Math.max(0, qty),
    }));
  };

  const setAllQuantities = (qty: number) => {
    const next: Record<string, number> = {};
    for (const lot of lots) {
      next[lot.id] = qty;
    }
    setQuantities(next);
  };

  // The labels that actually go on the paper: one per copy the staff asked for.
  const printableItems = useMemo(() => {
    const items: Array<PrintableLotItem & { printIndex: number }> = [];
    let count = 0;
    for (const lot of lots) {
      const qty = quantities[lot.id] || 0;
      for (let i = 0; i < qty; i++) {
        items.push({ ...lot, printIndex: ++count });
      }
    }
    return items;
  }, [lots, quantities]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {/* 1. Màn hình xem trước & cấu hình (ẩn hoàn toàn khi in) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 print:hidden">
        <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#0f4c3a] text-white">
                <Icon name="qr_code_2" className="text-[22px]" />
              </span>
              <div>
                <h2 className="text-[18px] font-bold text-gray-900">In tem mã lô hàng (QR)</h2>
                <p className="text-[12px] text-gray-500">
                  Quét mã QR trên tem để điền nhanh dòng kiểm kê trong app
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
              type="button"
            >
              <Icon name="close" className="text-[22px]" />
            </button>
          </div>

          <div className="grid flex-1 grid-cols-[340px_1fr] overflow-hidden">
            {/* CỘT TRÁI: CẤU HÌNH IN */}
            <aside className="space-y-5 overflow-y-auto border-r border-gray-200 bg-[#f9fafb] p-5">
              <div>
                <label className="text-[12.5px] font-bold uppercase tracking-wide text-gray-700">
                  1. Chọn máy in & khổ tem
                </label>
                <div className="mt-2 space-y-2">
                  <label
                    className={[
                      "flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-[12.5px] font-medium transition-colors",
                      labelSize === "50x30"
                        ? "border-[#0f4c3a] bg-emerald-50/50 text-[#0f4c3a]"
                        : "border-gray-200 bg-white hover:border-gray-300",
                    ].join(" ")}
                  >
                    <input
                      checked={labelSize === "50x30"}
                      className="accent-[#0f4c3a]"
                      name="labelsize"
                      onChange={() => setLabelSize("50x30")}
                      type="radio"
                    />
                    <div>
                      <b className="block">Decal cuộn: 50mm × 30mm</b>
                      <span className="text-[11px] text-gray-500">Máy in nhiệt Xprinter / Bixolon 1 hàng</span>
                    </div>
                  </label>

                  <label
                    className={[
                      "flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-[12.5px] font-medium transition-colors",
                      labelSize === "35x22"
                        ? "border-[#0f4c3a] bg-emerald-50/50 text-[#0f4c3a]"
                        : "border-gray-200 bg-white hover:border-gray-300",
                    ].join(" ")}
                  >
                    <input
                      checked={labelSize === "35x22"}
                      className="accent-[#0f4c3a]"
                      name="labelsize"
                      onChange={() => setLabelSize("35x22")}
                      type="radio"
                    />
                    <div>
                      <b className="block">Decal cuộn: 35mm × 22mm</b>
                      <span className="text-[11px] text-gray-500">Máy in nhiệt khổ nhỏ (mỹ phẩm, phụ kiện)</span>
                    </div>
                  </label>

                  <label
                    className={[
                      "flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-[12.5px] font-medium transition-colors",
                      labelSize === "a4"
                        ? "border-[#0f4c3a] bg-emerald-50/50 text-[#0f4c3a]"
                        : "border-gray-200 bg-white hover:border-gray-300",
                    ].join(" ")}
                  >
                    <input
                      checked={labelSize === "a4"}
                      className="accent-[#0f4c3a]"
                      name="labelsize"
                      onChange={() => setLabelSize("a4")}
                      type="radio"
                    />
                    <div>
                      <b className="block">Tờ decal A4 (Tomy 145 / Grid)</b>
                      <span className="text-[11px] text-gray-500">In lưới nhiều tem trên máy in văn phòng A4 / PDF</span>
                    </div>
                  </label>

                  {labelSize === "a4" && (
                    <div className="ml-6 flex items-center gap-4 rounded-lg border border-gray-200 bg-white p-2 text-[12px]">
                      <span className="font-medium text-gray-500">Hướng in:</span>
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          checked={a4Orientation === "landscape"}
                          className="accent-[#0f4c3a]"
                          name="a4_orient"
                          onChange={() => setA4Orientation("landscape")}
                          type="radio"
                        />
                        <span>Khổ ngang (5 cột)</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-1">
                        <input
                          checked={a4Orientation === "portrait"}
                          className="accent-[#0f4c3a]"
                          name="a4_orient"
                          onChange={() => setA4Orientation("portrait")}
                          type="radio"
                        />
                        <span>Khổ dọc (4 cột)</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="text-[12.5px] font-bold uppercase tracking-wide text-gray-700">
                  2. Số lượng tem mỗi lô
                </label>
                <div className="mt-2 flex gap-2">
                  <button
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                    onClick={() => setAllQuantities(1)}
                    type="button"
                  >
                    Mỗi loại 1
                  </button>
                  <button
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                    onClick={() => setAllQuantities(2)}
                    type="button"
                  >
                    Mỗi loại 2
                  </button>
                  <button
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                    onClick={() => setAllQuantities(5)}
                    type="button"
                  >
                    Mỗi loại 5
                  </button>
                </div>

                <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2 text-[12px]">
                  {lots.map((lot) => (
                    <div
                      className="flex items-center justify-between border-b border-gray-100 pb-1.5 last:border-none"
                      key={lot.id}
                    >
                      <div className="truncate pr-2">
                        <p className="truncate font-semibold text-gray-800">{lot.productName}</p>
                        <p className="font-mono text-[10.5px] text-gray-500">
                          {lot.barcode || lot.sku}
                        </p>
                      </div>
                      <input
                        className="w-14 rounded border border-gray-300 px-1.5 py-1 text-center font-bold text-[#0f4c3a] outline-none"
                        max={500}
                        min={0}
                        onChange={(e) => updateQuantity(lot.id, Number(e.target.value))}
                        type="number"
                        value={quantities[lot.id] ?? 1}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0f4c3a] py-3.5 text-[14px] font-bold text-white shadow-lg shadow-emerald-200 transition-all hover:bg-[#0a3528] disabled:opacity-50"
                  disabled={printableItems.length === 0}
                  onClick={handlePrint}
                  type="button"
                >
                  <Icon name="print" className="text-[20px]" />
                  In {printableItems.length} con tem ngay
                </button>
                <p className="mt-2 text-center text-[11px] text-gray-400">
                  {labelSize === "a4"
                    ? "Chế độ A4: In trên giấy Tomy nhiều tem"
                    : "Chế độ cuộn: Mỗi tem 1 trang giấy nhiệt"}
                </p>
              </div>
            </aside>

            {/* CỘT PHẢI: XEM TRƯỚC BẢN IN */}
            <main className="flex-1 overflow-y-auto bg-gray-100 p-6">
              <div className="mb-3 flex items-center justify-between text-[13px] text-gray-600">
                <span className="font-medium">
                  Xem trước: Tổng cộng <b>{printableItems.length}</b> con tem
                </span>
                <span className="rounded bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-[#0f4c3a]">
                  {labelSize === "50x30"
                    ? "Cuộn 50 × 30 mm"
                    : labelSize === "35x22"
                      ? "Cuộn 35 × 22 mm"
                      : "Tờ A4 Tomy Grid"}
                </span>
              </div>

              {printableItems.length === 0 ? (
                <div className="grid h-80 place-items-center rounded-2xl border-2 border-dashed border-gray-300 bg-white text-gray-400">
                  <p>Chưa chọn số lượng tem để in. Vui lòng tăng số lượng ở cột bên trái.</p>
                </div>
              ) : (
                <div className="flex flex-wrap justify-start gap-4">
                  {printableItems.map((item, idx) => (
                    <div
                      className="flex h-[200px] w-[240px] flex-col items-center justify-between overflow-hidden rounded-xl border border-gray-300 bg-white p-2.5 text-center text-black shadow-sm"
                      key={`${item.id}-${idx}`}
                    >
                      <div className="w-full border-b border-gray-200 pb-1 leading-tight">
                        <p className="truncate text-[9px] font-black uppercase tracking-wider text-gray-600">
                          {shopName}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-bold text-gray-900" title={item.productName}>
                          {item.productName}
                        </p>
                        {item.attributeText && (
                          <span className="mt-0.5 inline-block max-w-full truncate rounded bg-gray-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-gray-800">
                            {item.attributeText}
                          </span>
                        )}
                      </div>

                      <div className="my-1 flex w-full items-center justify-center overflow-hidden px-1">
                        <QrSvg size={96} value={item.barcode || ""} />
                      </div>

                      <div className="flex w-full items-center justify-between gap-2 border-t border-gray-200 pt-1 text-[10px] leading-none">
                        <span className="truncate font-mono font-semibold text-gray-700" title={item.sku}>
                          {item.sku}
                        </span>
                        <span className="shrink-0 font-semibold text-gray-600">Lô {item.lotNumber}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </main>
          </div>
        </div>
      </div>

      {/* 2. Portal in ấn chuyên dụng vào document.body */}
      {createPortal(
        <div id="printable-lot-label-portal">
          <style>{`
            @media screen {
              #printable-lot-label-portal {
                display: none !important;
              }
            }
            @media print {
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                width: 100% !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body > *:not(#printable-lot-label-portal) {
                display: none !important;
              }
              #printable-lot-label-portal {
                display: block !important;
                position: static !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
              }

              ${labelSize === "a4" ? `
                @page {
                  size: A4 ${a4Orientation};
                  margin: 6mm 6mm 6mm 6mm;
                }
                .lot-print-grid {
                  display: grid !important;
                  grid-template-columns: ${a4Orientation === "landscape" ? "repeat(5, 1fr)" : "repeat(4, 1fr)"} !important;
                  gap: 2.5mm !important;
                  width: 100% !important;
                  box-sizing: border-box !important;
                }
                .lot-print-card {
                  border: 1px dashed #777777 !important;
                  border-radius: 3px !important;
                  width: 100% !important;
                  height: 31mm !important;
                  max-height: 31mm !important;
                  padding: 1.5mm 2mm !important;
                  box-sizing: border-box !important;
                  display: flex !important;
                  flex-direction: column !important;
                  justify-content: space-between !important;
                  align-items: center !important;
                  text-align: center !important;
                  background: #ffffff !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                  overflow: hidden !important;
                }
              ` : `
                @page {
                  size: ${labelSize === "50x30" ? "50mm 30mm" : "35mm 22mm"};
                  margin: 0 !important;
                }
                .lot-print-grid {
                  display: block !important;
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }
                .lot-print-card {
                  width: ${labelSize === "50x30" ? "50mm" : "35mm"} !important;
                  height: ${labelSize === "50x30" ? "30mm" : "22mm"} !important;
                  max-width: ${labelSize === "50x30" ? "50mm" : "35mm"} !important;
                  max-height: ${labelSize === "50x30" ? "30mm" : "22mm"} !important;
                  padding: 1mm 1.5mm !important;
                  box-sizing: border-box !important;
                  display: flex !important;
                  flex-direction: column !important;
                  justify-content: space-between !important;
                  align-items: center !important;
                  text-align: center !important;
                  background: #ffffff !important;
                  page-break-after: always !important;
                  break-after: page !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                  overflow: hidden !important;
                }
              `}
            }
          `}</style>

          <div className="lot-print-grid">
            {printableItems.map((item, idx) => (
              <div className="lot-print-card" key={`print-${item.id}-${idx}`}>
                <div style={{ width: "100%", overflow: "hidden", lineHeight: 1.15 }}>
                  <div
                    style={{
                      fontSize: labelSize === "35x22" ? "5.5pt" : "6.5pt",
                      fontWeight: "bold",
                      textTransform: "uppercase",
                      color: "#333",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {shopName}
                  </div>
                  <div
                    style={{
                      fontSize: labelSize === "35x22" ? "5.5pt" : item.productName.length > 22 ? "6.5pt" : "7.2pt",
                      fontWeight: "bold",
                      lineHeight: 1.15,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={item.productName}
                  >
                    {item.productName}
                  </div>
                  {item.attributeText && (
                    <div
                      style={{
                        fontSize: labelSize === "35x22" ? "5pt" : "5.8pt",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        color: "#555",
                      }}
                    >
                      {item.attributeText}
                    </div>
                  )}
                </div>

                {/* QR của mã lô: chỉ chứa mã, app tra cứu phần còn lại */}
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    margin: labelSize === "35x22" ? "0.2mm 0" : "0.5mm 0",
                  }}
                >
                  <QrSvg
                    size={labelSize === "35x22" ? 64 : 96}
                    value={item.barcode || ""}
                  />
                </div>

                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "6.5pt",
                    lineHeight: 1,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontWeight: "bold",
                      fontSize: labelSize === "35x22" ? "5.5pt" : "6.2pt",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      flex: "1 1 auto",
                      minWidth: 0,
                      textAlign: "left",
                    }}
                    title={item.barcode || undefined}
                  >
                    {item.barcode || item.sku}
                  </span>
                  <span
                    style={{
                      fontSize: labelSize === "35x22" ? "5.5pt" : "6.2pt",
                      whiteSpace: "nowrap",
                      flex: "0 0 auto",
                      marginLeft: "auto",
                    }}
                  >
                    Lô {item.lotNumber}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
