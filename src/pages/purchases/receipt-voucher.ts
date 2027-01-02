import type { ReceiptDetail } from "@/api/purchases";

const money = (value: string) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 2 }).format(Number(value));
const date = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value)) : "—";

// A separate document keeps application controls and unrelated print CSS off the voucher.
// User-provided values are always inserted as text.
export function renderReceiptVoucher(doc: Document, receipt: ReceiptDetail, showFinance = true) {
  const finance = showFinance && receipt.paidAmount !== undefined && receipt.debtAmount !== undefined;
  const snapshot = receipt.documentSnapshot;
  const business = snapshot?.business ?? receipt.business;
  const supplier = snapshot?.supplier ?? receipt.supplier;
  const creatorName = snapshot ? snapshot.creatorName : receipt.createdByUser?.fullName;
  const poCode = snapshot ? snapshot.poCode : receipt.po?.poCode;
  const identities = new Map(snapshot?.items.map(item => [item.receiptItemId, item]));
  doc.documentElement.lang = "vi";
  doc.head.replaceChildren();
  doc.body.replaceChildren();
  doc.title = `Phiếu nhập hàng ${receipt.receiptCode}`;
  const meta = doc.createElement("meta");
  meta.setAttribute("charset", "utf-8");
  const style = doc.createElement("style");
  style.textContent = `
    @page { size: A4 portrait; margin: 14mm 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #e9edf0; color: #111; font: 12px/1.5 Arial, sans-serif; }
    main { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 14mm 12mm; background: white; overflow-wrap: anywhere; }
    header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #222; padding-bottom: 12px; }
    header strong { font-size: 15px; } header aside { text-align: right; }
    h1 { font-size: 23px; letter-spacing: 1px; text-align: center; margin: 22px 0 4px; }
    p { margin: 4px 0; } .date { text-align: center; margin-bottom: 18px; }
    .details { margin: 14px 0; } .notice { border: 1px solid #777; padding: 8px 10px; margin: 12px 0; font-size: 11px; }
    .cancelled { font-size: 20px; font-weight: bold; text-align: center; border: 2px solid #111; padding: 8px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; }
    th, td { border: 1px solid #333; padding: 7px 5px; vertical-align: top; overflow-wrap: anywhere; }
    th { background: #f2f3f4; text-align: left; } th:first-child { width: 5%; }
    th:nth-child(2) { width: 34%; } th:nth-child(3) { width: 9%; } th:nth-child(4) { width: 10%; }
    th:nth-child(5) { width: 20%; } th:nth-child(6) { width: 22%; }
    .number { text-align: right; } .sub { color: #444; font-size: 11px; margin-top: 2px; }
    .summary { margin: 16px 0 10px auto; width: 65%; break-inside: avoid; }
    .summary p { display: flex; justify-content: space-between; gap: 14px; padding: 4px 0; }
    .summary p:first-child { font-size: 14px; border-bottom: 1px solid #777; }
    .signatures { display: flex; gap: 16px; justify-content: space-between; margin-top: 30px; text-align: center; break-inside: avoid; }
    .signatures > div { flex: 1; } .signatures span { display: block; font-size: 11px; font-style: italic; margin-top: 3px; }
    .signature-name { margin-top: 65px; min-height: 18px; }
    footer { margin-top: 25px; border-top: 1px solid #aaa; padding-top: 8px; font-size: 11px; color: #444; }
    tr { break-inside: avoid; } thead { display: table-header-group; }
    @media print { body { background: white; } main { width: auto; min-height: 0; margin: 0; padding: 0; } }
  `;
  doc.head.append(meta, style);
  const el = (tag: string, text = "", className = "") => {
    const node = doc.createElement(tag); node.textContent = text; node.className = className; return node;
  };
  const main = el("main");
  const header = el("header"); const company = el("div"); const reference = el("aside");
  company.append(el("strong", business?.name || "Đơn vị nhận hàng"), el("p", `Địa chỉ: ${business?.address || "—"}`), el("p", `Điện thoại: ${business?.phone || "—"}`));
  reference.append(el("strong", receipt.receiptCode), el("p", "Chứng từ nhập hàng"));
  header.append(company, reference); main.append(header, el("h1", "PHIẾU NHẬP HÀNG"), el("p", `Ngày nhận: ${date(receipt.receivedAt)}`, "date"));
  if (receipt.status === "CANCELLED") main.append(el("p", "PHIẾU ĐÃ HỦY", "cancelled"));
  const details = el("section", "", "details");
  details.append(el("p", `Nhà cung cấp: ${supplier.name}`), el("p", `Mã NCC: ${supplier.supplierCode || "—"} · Mã số thuế: ${supplier.taxCode || "—"}`),
    el("p", `Địa chỉ: ${supplier.address || "—"}`), el("p", `Điện thoại: ${supplier.phone || "—"} · Người liên hệ: ${supplier.contactPerson || "—"}`),
    el("p", `Căn cứ đơn đặt mua: ${poCode || "Phiếu nhập trực tiếp"}`), el("p", `Người lập phiếu: ${creatorName || "—"}`));
  if (receipt.deliveryReference) details.append(el("p", `Căn cứ giao nhận: ${receipt.deliveryReference}`));
  details.append(el("p", `Ghi chú: ${receipt.deliveryNote || "—"}`));
  main.append(details);
  if (!snapshot) main.append(el("p", "Phiếu cũ chưa lưu bản thông tin tại thời điểm nhận. Tên hàng và thông tin đơn vị dưới đây lấy từ hồ sơ hiện tại.", "notice"));
  const table = el("table"); const thead = el("thead"); const heading = el("tr");
  ["STT", "Tên hàng / SKU / Lô", "ĐVT", "Thực nhận", "Đơn giá (VND)", "Thành tiền (VND)"].forEach(text => heading.append(el("th", text)));
  thead.append(heading); const tbody = el("tbody");
  for (const [index, item] of receipt.purchaseReceiptItems.entries()) {
    const identity = identities.get(item.id); const row = el("tr"); const product = el("td");
    product.append(el("strong", identity?.name ?? item.variant.template.name), el("div", `SKU: ${identity?.sku ?? item.variant.sku}`, "sub"));
    if (identity?.barcode) product.append(el("div", `Mã vạch: ${identity.barcode}`, "sub"));
    if (item.purchaseGroup) product.append(el("div", `Nhóm kiện: ${item.purchaseGroup}`, "sub"));
    if (item.purchaseQty != null) product.append(el("div", `${item.purchaseQty} ${item.purchaseUnit} × ${item.unitsPerPurchase} = ${item.receivedQty} ${(identity ? identity.unit : item.variant.template.unitOfMeasure) || "sản phẩm"}`, "sub"));
    const lot = identity ? identity.lotNumber : item.lot?.lotNumber;
    if (lot) {
      product.append(el("div", `Lô: ${lot}`, "sub"), el("div", `HSD: ${date(identity ? identity.expirationDate : item.lot?.expirationDate)}`, "sub"));
      const manufacturing = identity ? identity.manufacturingDate : item.lot?.manufacturingDate;
      if (manufacturing) product.append(el("div", `NSX: ${date(manufacturing)}`, "sub"));
    }
    row.append(el("td", String(index + 1)), product, el("td", (item.purchaseUnit ?? (identity ? identity.unit : item.variant.template.unitOfMeasure)) || "—"),
      el("td", (item.purchaseQty ?? item.receivedQty).toLocaleString("vi-VN"), "number"), el("td", money(item.purchasePrice ?? item.actualCost), "number"), el("td", money(item.subtotal), "number"));
    tbody.append(row);
  }
  table.append(thead, tbody); main.append(table);
  const summary = el("section", "", "summary");
  for (const [label, value] of [["Tổng tiền hàng", receipt.totalAmount], ...(finance ? [["Đã thanh toán", receipt.paidAmount], ["Giảm trừ trả hàng", receipt.returnCreditAmount ?? "0"], ["Bù trừ vào", receipt.creditAppliedAmount ?? "0"], ["Chuyển tín dụng", receipt.creditTransferredAmount ?? "0"], ["Còn phải trả NCC", receipt.debtAmount], ["Tín dụng còn bù trừ", receipt.creditAmount ?? "0"]] : [])]) {
    const line = el("p"); line.append(el("span", label), el("strong", money(value))); summary.append(line);
  }
  main.append(summary, el("p", finance ? "Thanh toán và số lượng/giá trên phiếu phản ánh dữ liệu đã lưu tại thời điểm xuất bản in." : "Số lượng và giá trên phiếu phản ánh dữ liệu đã lưu tại thời điểm xuất bản in.", "sub"));
  if ((receipt.inventoryLedger ?? []).some(entry => entry.transactionType !== "PURCHASE_RECEIPT")) main.append(el("p", "Phiếu đã có điều chỉnh. Số liệu trên là số liệu sau điều chỉnh.", "notice"));
  const signatures = el("section", "", "signatures");
  for (const [label, name] of [["Người giao hàng", ""], ["Người nhận hàng", ""], ["Người lập phiếu", creatorName || ""]]) {
    const signature = el("div"); signature.append(el("strong", label), el("span", "(Ký, ghi rõ họ tên)"), el("p", name, "signature-name")); signatures.append(signature);
  }
  main.append(signatures, el("footer", `Mã phiếu: ${receipt.receiptCode} · Lưu tại mục Phiếu nhận hàng.`));
  doc.body.append(main);
}
