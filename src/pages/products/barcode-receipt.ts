import { renderBarcodeToSvg } from "@/components/barcode/barcode-svg";

export type ReceiptBarcodeWidth = "80" | "58";
export type ReceiptBarcodeColumns = 1 | 2;

export interface BarcodeReceiptItem {
  id: string;
  sku: string;
  barcode: string;
  templateName: string;
  attributeText: string;
  price: number;
}

export interface BarcodeReceiptOptions {
  width: ReceiptBarcodeWidth;
  columns: ReceiptBarcodeColumns;
  shopName: string;
  showShopName: boolean;
  showSku: boolean;
  showPrice: boolean;
}

const vnd = (value: number) => `${new Intl.NumberFormat("vi-VN").format(Math.round(value || 0))} đ`;

// Match sale-receipt.ts exactly: `@page { size: auto; margin: 3mm; }` + `.receipt { width: 72mm | 50mm }`
// lets the Epson TM-T82III driver auto-cut right after the last printed line instead of feeding a fixed page.
export function renderBarcodeReceipt(
  doc: Document,
  items: BarcodeReceiptItem[],
  options: BarcodeReceiptOptions,
) {
  if (items.length === 0) throw new Error("Chưa có tem nào để in.");

  const is58 = options.width === "58";
  const twoCol = !is58 && options.columns === 2;
  const svgMetrics = is58
    ? { width: 1.7, height: 54, fontSize: 11.5, margin: 1, textMargin: 1.5 }
    : twoCol
      ? { width: 1.3, height: 36, fontSize: 9.5, margin: 1, textMargin: 1 }
      : { width: 2.2, height: 68, fontSize: 13, margin: 2, textMargin: 2 };

  doc.documentElement.lang = "vi";
  doc.title = `Tem mã vạch (${items.length})`;
  doc.head.replaceChildren();
  doc.body.replaceChildren();

  const meta = doc.createElement("meta");
  meta.setAttribute("charset", "utf-8");

  const style = doc.createElement("style");
  style.textContent = `
    @page { size: auto; margin: 3mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #000; background: #fff; font: 12px/1.35 Arial, sans-serif; }
    .receipt { width: ${is58 ? "50" : "72"}mm; max-width: 100%; margin: 0 auto; overflow-wrap: anywhere; }
    .receipt.two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .item { padding: ${twoCol ? "2mm 1.5mm" : "2.5mm 0"}; text-align: center; break-inside: avoid; }
    .receipt:not(.two-col) .item + .item { border-top: 1px dashed #000; }
    .receipt.two-col .item { border-bottom: 1px dashed #000; }
    .receipt.two-col .item:nth-child(odd) { border-right: 1px dashed #000; }
    .receipt.two-col .item.last-row { border-bottom: none; }
    .shop { font-size: ${twoCol ? "8px" : "9.5px"}; font-weight: bold; text-transform: uppercase; letter-spacing: 0.04em; }
    .name { font-size: ${twoCol ? "10px" : is58 ? "11.5px" : "13px"}; font-weight: bold; line-height: 1.25; }
    .attr { font-size: ${twoCol ? "8.5px" : "10.5px"}; }
    .barcode-wrap { margin: 2mm 0 1.5mm; display: flex; justify-content: center; width: 100%; }
    .barcode-wrap svg { width: ${twoCol ? "auto" : "100%"}; max-width: 100%; max-height: ${twoCol ? "16mm" : "26mm"}; height: auto; display: block; margin: 0 auto; }
    .line { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-top: 1mm; }
    .line > :last-child { flex-shrink: 0; text-align: right; }
    .sku { font-family: monospace; font-size: ${twoCol ? "8.5px" : "11px"}; font-weight: bold; text-align: left; }
    .price { font-size: ${twoCol ? "10.5px" : is58 ? "12px" : "14px"}; font-weight: bold; white-space: nowrap; margin-left: auto; }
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

  const lastRowStart = twoCol
    ? items.length % 2 === 0
      ? items.length - 2
      : items.length - 1
    : items.length - 1;

  items.forEach((item, index) => {
    const card = doc.createElement("div");
    card.className = twoCol && index >= lastRowStart ? "item last-row" : "item";

    if (options.showShopName && options.shopName) {
      card.append(element("div", options.shopName, "shop"));
    }
    card.append(element("div", item.templateName, "name"));
    if (item.attributeText) {
      card.append(element("div", item.attributeText, "attr"));
    }

    const barcodeWrap = doc.createElement("div");
    barcodeWrap.className = "barcode-wrap";
    const codeValue = (item.barcode || item.sku || "").trim();
    if (codeValue) {
      const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      barcodeWrap.append(svg);
      card.append(barcodeWrap);
      renderBarcodeToSvg(svg, {
        value: codeValue,
        ...svgMetrics,
        displayValue: true,
      });
    } else {
      barcodeWrap.append(element("span", "Chưa có mã"));
      card.append(barcodeWrap);
    }

    if (options.showSku || options.showPrice) {
      const metaRow = doc.createElement("div");
      metaRow.className = "line";
      if (options.showSku && item.sku) {
        metaRow.append(element("span", item.sku, "sku"));
      }
      if (options.showPrice) {
        metaRow.append(element("span", vnd(item.price), "price"));
      }
      card.append(metaRow);
    }

    receipt.append(card);
  });

  doc.body.append(toolbar, receipt);
}

export function printBarcodeReceipt(
  items: BarcodeReceiptItem[],
  options: BarcodeReceiptOptions,
) {
  if (items.length === 0) throw new Error("Chưa có tem nào để in.");
  const popup = window.open("", "_blank", "popup,width=460,height=720");
  if (!popup) {
    throw new Error("Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên cho trang này rồi bấm In tem lại.");
  }
  renderBarcodeReceipt(popup.document, items, options);
  popup.focus();
  popup.print();
}

// Chrome launched with --kiosk-printing submits this frame to the configured printer.
// A regular browser will still show its print dialog. No popup permission is needed.
export function printBarcodeReceiptInFrame(
  items: BarcodeReceiptItem[],
  options: BarcodeReceiptOptions,
): Promise<void> {
  if (items.length === 0) {
    return Promise.reject(new Error("Chưa có tem nào để in."));
  }
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.title = "Tem mã vạch gửi máy in";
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
        renderBarcodeReceipt(frame.contentDocument, items, options);
        await frame.contentDocument.fonts?.ready;
        await new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready())));
        if (!frame.isConnected) return;
        frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
        window.clearTimeout(timeout);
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
