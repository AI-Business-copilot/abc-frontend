import { describe, expect, it, vi } from "vitest";
import {
  printBarcodeReceipt,
  renderBarcodeReceipt,
  type BarcodeReceiptItem,
  type BarcodeReceiptOptions,
} from "@/pages/products/barcode-receipt";

function sampleItem(overrides: Partial<BarcodeReceiptItem> = {}): BarcodeReceiptItem {
  return {
    id: "v-1",
    sku: "MP-SRM-005",
    barcode: "MP-SRM-005",
    templateName: "Sữa rửa mặt tạo bọt 100ml",
    attributeText: "Chai 100ml",
    price: 98000,
    ...overrides,
  };
}

function baseOptions(overrides: Partial<BarcodeReceiptOptions> = {}): BarcodeReceiptOptions {
  return {
    width: "80",
    columns: 1,
    shopName: "AUUUU",
    showShopName: true,
    showSku: true,
    showPrice: true,
    ...overrides,
  };
}

describe("thermal receipt barcode printing (bill-matched)", () => {
  it("uses exact sale-receipt @page and .receipt width rules for 80mm continuous roll", () => {
    const doc = document.implementation.createHTMLDocument();
    renderBarcodeReceipt(
      doc,
      [sampleItem(), sampleItem({ id: "v-2", sku: "8938505974192", barcode: "8938505974192", price: 145000 })],
      baseOptions({ width: "80", columns: 1 }),
    );

    const styleText = doc.head.textContent || "";
    expect(styleText).toContain("@page { size: auto; margin: 3mm; }");
    expect(styleText).toContain("width: 72mm;");
    expect(styleText).not.toContain("page-break-after: always");

    const receipt = doc.querySelector("main.receipt")!;
    expect(receipt.classList.contains("two-col")).toBe(false);

    const items = doc.querySelectorAll(".item");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Sữa rửa mặt tạo bọt 100ml");
    expect(items[0].textContent).toContain("MP-SRM-005");
    expect(items[0].textContent).toContain("98.000 đ");
    expect(items[0].querySelector("svg")).not.toBeNull();
    expect(items[1].querySelector("svg")).not.toBeNull();
  });

  it("supports 2-column 80mm layout and marks last row properly for odd/even counts", () => {
    const docOdd = document.implementation.createHTMLDocument();
    renderBarcodeReceipt(
      docOdd,
      [sampleItem({ id: "1" }), sampleItem({ id: "2" }), sampleItem({ id: "3" })],
      baseOptions({ width: "80", columns: 2 }),
    );
    expect(docOdd.querySelector("main.receipt")?.classList.contains("two-col")).toBe(true);
    const oddItems = docOdd.querySelectorAll(".item");
    expect(oddItems[0].classList.contains("last-row")).toBe(false);
    expect(oddItems[1].classList.contains("last-row")).toBe(false);
    expect(oddItems[2].classList.contains("last-row")).toBe(true);

    const docEven = document.implementation.createHTMLDocument();
    renderBarcodeReceipt(
      docEven,
      [sampleItem({ id: "1" }), sampleItem({ id: "2" }), sampleItem({ id: "3" }), sampleItem({ id: "4" })],
      baseOptions({ width: "80", columns: 2 }),
    );
    const evenItems = docEven.querySelectorAll(".item");
    expect(evenItems[1].classList.contains("last-row")).toBe(false);
    expect(evenItems[2].classList.contains("last-row")).toBe(true);
    expect(evenItems[3].classList.contains("last-row")).toBe(true);
  });

  it("forces 1-column 50mm printable width for 58mm receipt printers", () => {
    const doc = document.implementation.createHTMLDocument();
    renderBarcodeReceipt(doc, [sampleItem()], baseOptions({ width: "58", columns: 2 }));
    expect(doc.head.textContent).toContain("width: 50mm;");
    expect(doc.querySelector("main.receipt")?.classList.contains("two-col")).toBe(false);
  });

  it("renders product and shop text safely without interpreting HTML markup", () => {
    const doc = document.implementation.createHTMLDocument();
    renderBarcodeReceipt(
      doc,
      [sampleItem({ templateName: '<script>alert(1)</script>', attributeText: '<img src=x onerror="alert(2)">' })],
      baseOptions({ shopName: "<b>Shop</b>" }),
    );
    expect(doc.querySelector("script, img, b")).toBeNull();
    expect(doc.body.textContent).toContain("<script>alert(1)</script>");
    expect(doc.body.textContent).toContain('<img src=x onerror="alert(2)">');
  });

  it("explains how to recover when browser blocks popup, matching sale-receipt.ts", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(() => printBarcodeReceipt([sampleItem()], baseOptions())).toThrow("Cho phép cửa sổ bật lên");
  });

  it("throws when asked to render zero labels", () => {
    const doc = document.implementation.createHTMLDocument();
    expect(() => renderBarcodeReceipt(doc, [], baseOptions())).toThrow("Chưa có tem nào để in");
  });
});
