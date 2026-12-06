import QRCode from "qrcode";

export type LotReceiptWidth = "80";
export type LotReceiptColumns = 1 | 2;

export interface LotReceiptItem {
  id: string;
  /** The code printed on the label, like LI-2026-00001. Null when the lot has no code yet. */
  barcode: string | null;
  lotNumber: string;
  productName: string;
  sku: string;
  attributeText?: string;
}

export interface LotReceiptOptions {
  width: LotReceiptWidth;
  columns: LotReceiptColumns;
  shopName: string;
  showShopName: boolean;
}

/**
 * The width of the printable area of the roll, in millimetres.
 *
 * The Epson TM-T82III prints 80 mm paper but only 72 mm of it can carry ink, so the block is
 * sized to 72 mm and the driver does the rest.
 */
const ROLL_PRINTABLE_MM = 72;

/**
 * The side of the QR square, in millimetres.
 *
 * With one label per row the whole width is available, so the QR is as large as possible and the
 * phone reads it from a distance. With two labels per row each column is half the width, so the
 * QR shrinks to fit inside one column.
 */
function qrSizeMm(columns: LotReceiptColumns): number {
  return columns === 2 ? 30 : ROLL_PRINTABLE_MM - 10;
}

/**
 * Renders the lot labels on a receipt roll.
 *
 * The document is built apart from the app, like the sale receipt, so the print styles of the page
 * cannot leak into the labels. The page size is left on `auto` and the width is set on the block,
 * so the Epson driver cuts the roll right after the last label instead of feeding a fixed page.
 */
export async function renderLotLabelReceipt(
  doc: Document,
  items: LotReceiptItem[],
  options: LotReceiptOptions,
) {
  if (items.length === 0) throw new Error("Chưa có tem nào để in.");

  const twoCol = options.columns === 2;
  const qrMm = qrSizeMm(options.columns);

  doc.documentElement.lang = "vi";
  doc.title = `Tem mã lô (${items.length})`;
  doc.head.replaceChildren();
  doc.body.replaceChildren();

  const meta = doc.createElement("meta");
  meta.setAttribute("charset", "utf-8");

  const style = doc.createElement("style");
  style.textContent = `
    @page { size: auto; margin: 3mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #000; background: #fff; font: 12px/1.35 Arial, sans-serif; }
    .receipt { width: ${ROLL_PRINTABLE_MM}mm; max-width: 100%; margin: 0 auto; overflow-wrap: anywhere; }
    .receipt.two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .item { padding: ${twoCol ? "2mm 1.5mm" : "2.5mm 0"}; text-align: center; break-inside: avoid; }
    .receipt:not(.two-col) .item + .item { border-top: 1px dashed #000; }
    .receipt.two-col .item.row-sep { border-bottom: 1px dashed #000; }
    .receipt.two-col .item.col-sep { border-right: 1px dashed #000; }
    .shop { font-size: ${twoCol ? "8px" : "9.5px"}; font-weight: bold; text-transform: uppercase; letter-spacing: 0.04em; }
    .name { font-size: ${twoCol ? "10px" : "13px"}; font-weight: bold; line-height: 1.25; }
    .attr { font-size: ${twoCol ? "8.5px" : "10.5px"}; }
    .qr-wrap { margin: 2mm 0 1.5mm; display: flex; justify-content: center; width: 100%; }
    .qr-wrap svg { width: ${qrMm}mm; height: ${qrMm}mm; display: block; margin: 0 auto; }
    .line { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-top: 1mm; }
    .line > :last-child { flex-shrink: 0; text-align: right; }
    .code { font-family: monospace; font-size: ${twoCol ? "8.5px" : "11px"}; font-weight: bold; text-align: left; }
    .lot { font-size: ${twoCol ? "8.5px" : "11px"}; font-weight: bold; white-space: nowrap; margin-left: auto; }
    .toolbar { padding: 12px; background: #f3f4f6; text-align: center; font: 13px/1.5 Arial, sans-serif; }
    button { padding: 8px 18px; cursor: pointer; }
    @media print { .toolbar { display: none; } }
  `;
  doc.head.append(meta, style);

  const element = (tag: string, text = "", className = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const toolbar = element("div", "", "toolbar");
  const printBtn = element("button", `In ${items.length} tem`) as HTMLButtonElement;
  printBtn.type = "button";
  printBtn.addEventListener("click", () => {
    doc.defaultView?.focus();
    doc.defaultView?.print();
  });
  toolbar.append(
    element(
      "p",
      `Chọn máy in Epson, giấy ${options.width} mm, tỷ lệ 100% và tắt đầu/chân trang trong hộp thoại in.`,
    ),
    printBtn,
  );

  const receipt = doc.createElement("main");
  receipt.className = twoCol ? "receipt two-col" : "receipt";

  // A row is complete when it holds two labels, so the last row may hold only one label.
  const lastRowStart = twoCol ? Math.floor((items.length - 1) / 2) * 2 : items.length - 1;

  for (const [index, item] of items.entries()) {
    const card = doc.createElement("div");
    const isLastSingle = twoCol && index === items.length - 1 && items.length % 2 === 1;
    card.className = twoCol
      ? `item${index >= lastRowStart ? "" : " row-sep"}${index % 2 === 0 && !isLastSingle ? " col-sep" : ""}`
      : "item";

    if (options.showShopName && options.shopName) {
      card.append(element("div", options.shopName, "shop"));
    }
    card.append(element("div", item.productName, "name"));
    if (item.attributeText) {
      card.append(element("div", item.attributeText, "attr"));
    }

    // The QR holds the code of the lot item and nothing else: the app looks the rest up, so a
    // printed label stays valid even when the data behind it changes.
    const qrWrap = doc.createElement("div");
    qrWrap.className = "qr-wrap";
    const codeValue = (item.barcode || "").trim();
    if (codeValue) {
      const svgMarkup = await QRCode.toString(codeValue, {
        type: "svg",
        margin: 1,
        errorCorrectionLevel: "M",
      });
      // The default "crispEdges" hint snaps the modules to the screen pixels. The label is printed
      // at a different size, so the snapping would make some modules uneven.
      qrWrap.innerHTML = svgMarkup.replace('shape-rendering="crispEdges"', 'shape-rendering="geometricPrecision"');
    } else {
      qrWrap.append(element("span", "Chưa có mã"));
    }
    card.append(qrWrap);

    const metaRow = doc.createElement("div");
    metaRow.className = "line";
    metaRow.append(element("span", codeValue || item.sku, "code"));
    metaRow.append(element("span", `Lô ${item.lotNumber}`, "lot"));
    card.append(metaRow);

    receipt.append(card);
  }

  doc.body.append(toolbar, receipt);
}

export async function printLotLabelReceipt(
  items: LotReceiptItem[],
  options: LotReceiptOptions,
) {
  if (items.length === 0) throw new Error("Chưa có tem nào để in.");
  const popup = window.open("", "_blank", "popup,width=460,height=720");
  if (!popup) {
    throw new Error("Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên cho trang này rồi bấm In tem lại.");
  }
  await renderLotLabelReceipt(popup.document, items, options);
  popup.focus();
  popup.print();
}

// Chrome launched with --kiosk-printing submits this frame to the configured printer.
// A regular browser will still show its print dialog. No popup permission is needed.
export async function printLotLabelReceiptInFrame(
  items: LotReceiptItem[],
  options: LotReceiptOptions,
): Promise<void> {
  if (items.length === 0) {
    return Promise.reject(new Error("Chưa có tem nào để in."));
  }
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.title = "Tem mã lô gửi máy in";
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:400px;height:600px;border:0";
    let started = false;
    const timeout = window.setTimeout(() => {
      frame.remove();
      reject(new Error("Chưa xác định được kết quả gửi in. Kiểm tra máy in trước khi in lại."));
    }, 120_000);
    frame.onload = async () => {
      if (started) return;
      started = true;
      try {
        if (!frame.contentDocument || !frame.contentWindow) throw new Error("Không thể tạo bản in.");
        await renderLotLabelReceipt(frame.contentDocument, items, options);
        await frame.contentDocument.fonts?.ready;
        await new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready())));
        if (!frame.isConnected) return;
        frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
        window.clearTimeout(timeout);
        // Fallback for browsers that omit afterprint. Keep the document available while spooling.
        window.setTimeout(() => frame.remove(), 120_000);
        resolve();
      } catch (error) {
        window.clearTimeout(timeout);
        frame.remove();
        reject(error);
      }
    };
    document.body.append(frame);
  });
}
