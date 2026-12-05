import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BarcodePrintModal, type PrintableVariant } from "@/pages/products/barcode-print-modal";
import * as barcodeReceipt from "@/pages/products/barcode-receipt";
import { saveReceiptPreferences } from "@/pages/sales/receipt-preferences";

const variants: PrintableVariant[] = [
  {
    id: "var-1",
    sku: "MP-SRM-005",
    barcode: "MP-SRM-005",
    templateName: "Sữa rửa mặt tạo bọt 100ml",
    attributeText: "Chai 100ml",
    price: 98000,
  },
];

describe("BarcodePrintModal receipt printer setup", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("switches to 80mm receipt printer mode, previews strip, persists prefs, and prints via popup by default (matching sale-detail)", () => {
    const printPopupSpy = vi.spyOn(barcodeReceipt, "printBarcodeReceipt").mockImplementation(() => {});
    const printFrameSpy = vi.spyOn(barcodeReceipt, "printBarcodeReceiptInFrame");
    const windowPrintSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    const { unmount } = render(
      <BarcodePrintModal shopName="ABC Store" variants={variants} onClose={() => {}} />,
    );

    const radio80 = screen.getByLabelText(/Máy in hóa đơn: Cuộn 80mm/i);
    fireEvent.click(radio80);

    expect(screen.getByTestId("receipt-barcode-preview")).toBeInTheDocument();
    expect(screen.getByText(/In giống hệt bill bán hàng/i)).toBeInTheDocument();
    expect(document.querySelector("#printable-barcode-portal")).toBeNull();

    fireEvent.click(screen.getByLabelText(/2 tem \/ hàng/i));
    expect(screen.getByTestId("receipt-barcode-preview").className).toContain("grid-cols-2");

    fireEvent.click(screen.getByRole("button", { name: /In 1 con tem ngay/i }));
    expect(printPopupSpy).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ sku: "MP-SRM-005" })]),
      expect.objectContaining({
        width: "80",
        columns: 2,
        shopName: "ABC Store",
        showShopName: true,
        showSku: true,
        showPrice: true,
      }),
    );
    expect(printFrameSpy).not.toHaveBeenCalled();
    expect(windowPrintSpy).not.toHaveBeenCalled();

    unmount();

    // Re-mounting restores saved receipt-80 + 2-column preference from localStorage.
    render(<BarcodePrintModal shopName="ABC Store" variants={variants} onClose={() => {}} />);
    expect((screen.getByLabelText(/Máy in hóa đơn: Cuộn 80mm/i) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/2 tem \/ hàng/i) as HTMLInputElement).checked).toBe(true);
  });

  it("prints via hidden iframe when automatic receipt preference is enabled (--kiosk-printing)", () => {
    saveReceiptPreferences({ automatic: true, width: "80" });
    const printFrameSpy = vi.spyOn(barcodeReceipt, "printBarcodeReceiptInFrame").mockResolvedValue(undefined);
    const printPopupSpy = vi.spyOn(barcodeReceipt, "printBarcodeReceipt").mockImplementation(() => {});

    render(<BarcodePrintModal shopName="ABC Store" variants={variants} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText(/Máy in hóa đơn: Cuộn 80mm/i));
    fireEvent.click(screen.getByRole("button", { name: /In 1 con tem ngay/i }));

    expect(printFrameSpy).toHaveBeenCalledTimes(1);
    expect(printPopupSpy).not.toHaveBeenCalled();
  });

  it("keeps decal portal and window.print() working for 50x30 sticker mode", () => {
    const windowPrintSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    const printFrameSpy = vi.spyOn(barcodeReceipt, "printBarcodeReceiptInFrame");

    render(<BarcodePrintModal shopName="ABC Store" variants={variants} onClose={() => {}} />);

    expect((screen.getByLabelText(/Decal cuộn: 50mm × 30mm/i) as HTMLInputElement).checked).toBe(true);
    expect(document.querySelector("#printable-barcode-portal")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /In 1 con tem ngay/i }));
    expect(windowPrintSpy).toHaveBeenCalledTimes(1);
    expect(printFrameSpy).not.toHaveBeenCalled();
  });
});
