import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LotCase, LotReturnTerms, LotScenario, LotSimulation } from "@/api/profit-simulation";
import { defaultStart, handlingText, promotionLinkFor, termsLinkFor, termsText } from "@/pages/ai-insights/simulation/lot-model";
import { LotSimulation as LotSimulationView } from "@/pages/ai-insights/simulation/lot-simulation";

const mocks = vi.hoisted(() => ({ getLotSimulation: vi.fn() }));
vi.mock("@/api/profit-simulation", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/profit-simulation")>()), getLotSimulation: mocks.getLotSimulation }));
// The chart library draws nothing in the test environment; the figures are what matter here.
vi.mock("@/pages/ai-insights/simulation/lot-chart", () => ({ LotProfitChart: ({ ariaLabel }: { ariaLabel: string }) => <div aria-label={ariaLabel} role="img" /> }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));

type Ready = Extract<LotSimulation, { status: "READY" }>;
// A lot of 30 at price 100 and cost 60, expiring in 20 days, with the handling mark 10 days before expiry (day 10 from tomorrow).
// The supplier takes back what is left at the mark for 50% of its cost. The money is the server's; it is worked out here the same way.
const PRICE = 100;
const COST = 60;
const QTY = 30;
const at = (full: number, discounted: number, leftover: number, discountPercent = 0, refundPct: number | null = 50): LotCase => {
  const revenue = full * PRICE + discounted * PRICE * (1 - discountPercent / 100);
  const refund = refundPct === null ? 0 : leftover * COST * (refundPct / 100);
  return {
    fullPriceUnits: full, discountedUnits: discounted, leftover, revenue, discountGiven: discounted * PRICE * (discountPercent / 100),
    refund, writeOff: leftover * COST - refund, result: revenue + refund - QTY * COST,
  };
};
const scenario = (discountPercent: number, startDay: number, mid: LotCase, low = mid, high = mid): LotScenario => ({
  id: discountPercent ? `d${discountPercent}-s${startDay}` : "none", discountPercent, startDay, windowDays: 10 - startDay + 1, extrapolated: false, low, mid, high,
});
const lot = { id: "lot-1", lotNumber: "L1", expirationDate: "2026-12-24", daysToExpiry: 20, quantity: QTY, variantId: "v1", sku: "KEM-1", productName: "Kem dưỡng", unitPrice: "100", unitCost: "60", earlierLots: [] };
const returnable: LotReturnTerms = { returnable: true, refundPct: 50, source: "RECEIPT", supplierName: "NCC A", receiptId: "r1", receiptCode: "PN-1" };
const unstated: LotReturnTerms = { returnable: null, refundPct: null, source: "NONE", supplierName: "NCC A", receiptId: "r1", receiptCode: "PN-1" };
const phases = { thresholds: { planDays: 180, discountDays: 90, clearanceDays: 10, custom: false }, markDay: 10, markDate: "2026-12-14", returnTerms: returnable, handling: "RETURN" as const };
const sim = (overrides: Partial<Ready> = {}): Ready => ({
  status: "READY", today: "2026-12-04", lot, responsive: true, model: { name: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false }, baselinePerDay: 0.5,
  ...phases,
  noPromotion: scenario(0, 1, at(5, 0, 25)),
  scenarios: [
    scenario(20, 1, at(0, 20, 10, 20), at(0, 15, 15, 20), at(0, 25, 5, 20)),
    scenario(40, 1, at(0, 25, 5, 40)),
    scenario(20, 7, at(2, 6, 22, 20)),
  ],
  startDays: [{ startDay: 1, date: "2026-12-05", windowDays: 10 }, { startDay: 7, date: "2026-12-11", windowDays: 4 }],
  recommendedId: "d20-s1",
  ...overrides,
});

describe("lot model", () => {
  it("says what happens at the mark and why, from the terms the lot was bought on", () => {
    expect(handlingText(phases)).toBe("trả nhà cung cấp, hoàn 50% giá vốn");
    expect(handlingText({ ...phases, handling: "QUARANTINE", returnTerms: unstated })).toBe("cách ly, hủy khi hết hạn");
    expect(termsText(phases)).toBe("Nhà cung cấp NCC A nhận trả hàng cận date, hoàn 50% giá vốn (theo phiếu nhập PN-1).");
    expect(termsText({ returnTerms: { ...returnable, returnable: false, refundPct: null, source: "POLICY" } })).toMatch(/không nhận trả hàng cận date \(theo chính sách đổi trả của nhà cung cấp\)/);
    expect(termsText({ returnTerms: unstated })).toMatch(/chưa khai điều kiện đổi trả cận date/);
    expect(termsLinkFor(phases)).toBe("/purchases/receipts/r1");
    expect(termsLinkFor({ returnTerms: { ...unstated, receiptId: null } })).toBe("/purchases/suppliers");
  });

  it("opens on the advised discount's start day, and the link opens the promotion from that day to the mark", () => {
    const data = sim();
    expect(defaultStart(data)).toBe(1);
    expect(defaultStart(sim({ recommendedId: "d20-s7" }))).toBe(7);
    expect(defaultStart(sim({ recommendedId: null }))).toBe(1);
    const promotion = new URL(promotionLinkFor(data, data.scenarios[0]), "http://x");
    expect(Object.fromEntries(promotion.searchParams)).toMatchObject({ new: "1", scope: "LOT", lot: "lot-1", value: "20", from: "2026-12-05", to: "2026-12-14" });
    expect(promotion.searchParams.get("name")).toBe("Giảm 20% lô L1 Kem dưỡng");
  });
});

describe("lot simulation screen", () => {
  beforeEach(() => mocks.getLotSimulation.mockReset());
  const renderView = () => render(<MemoryRouter><LotSimulationView lotItemId="lot-1" /></MemoryRouter>);
  const conclusion = () => within(screen.getByRole("region", { name: "Kết luận" }));
  const table = () => within(screen.getByRole("region", { name: "Các mức giảm" }));

  it("leads with the advised discount, what is left at the mark and how it is handled, then compares each discount with keeping the price", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    expect(await screen.findByText(/Kem dưỡng · Lô L1/)).toBeInTheDocument();
    expect(conclusion().getByRole("heading", { name: "Nên giảm 20% cho lô từ 05/12 đến 14/12" })).toBeInTheDocument();
    expect(conclusion().getByText(/còn khoảng 10 sẽ trả nhà cung cấp, hoàn 50% giá vốn\. Kết quả của lô: lãi khoảng 100 ₫, hơn giữ giá khoảng 650 ₫\./)).toBeInTheDocument();
    expect(conclusion().getByRole("link", { name: "Tạo khuyến mãi giảm 20% cho lô" })).toHaveAttribute("href", expect.stringContaining("scope=LOT&lot=lot-1&value=20&from=2026-12-05&to=2026-12-14"));
    expect(conclusion().getByText(/khi đó lập phiếu trả nhà cung cấp theo số tồn thật/)).toBeInTheDocument();

    const facts = within(screen.getByRole("region", { name: "Lô hàng" }));
    expect(facts.getByText("Trả nhà cung cấp")).toBeInTheDocument();
    expect(facts.getByText(/Nhà cung cấp NCC A nhận trả hàng cận date, hoàn 50% giá vốn \(theo phiếu nhập PN-1\)/)).toBeInTheDocument();
    expect(facts.getByRole("link", { name: "Xem hoặc sửa chính sách" })).toHaveAttribute("href", "/purchases/receipts/r1");

    expect(table().getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Giữ giá", "Giảm 20%", "Giảm 40%"]);
    expect(table().getByRole("radio", { name: "Giảm 20%" })).toBeChecked();
    expect(table().getByText("Gợi ý")).toBeInTheDocument();
    expect(table().getByRole("columnheader", { name: "Vốn mất sau tiền hoàn" })).toBeInTheDocument();
    expect(table().getByText("+ 650 ₫")).toBeInTheDocument();
    expect(table().getByText("+ 400 ₫")).toBeInTheDocument();
    expect(screen.queryByText(/xả rẻ|không làm gì/i)).not.toBeInTheDocument();
  });

  it("follows the sum of the chosen row, the refund at the mark included, with the range of a weaker and a stronger sale", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    const details = within((await screen.findByText("Xem cách tính: giảm 20%")).closest("details") as HTMLElement);
    expect(details.getByText(/Khuyến mãi giảm 20% đến mốc xử lý/)).toBeInTheDocument();
    expect(details.getByText(/Trả nhà cung cấp tại mốc \(tiền hoàn 50%\)/)).toBeInTheDocument();
    expect(details.getByText("1.900 ₫")).toBeInTheDocument();
    expect(details.getByText("100 ₫")).toBeInTheDocument();
    expect(details.getByText(/còn tại mốc khoảng 5–15 sản phẩm, kết quả của lô từ -150 ₫ đến 350 ₫/)).toBeInTheDocument();
  });

  it("lets the owner look at another discount and still make its promotion", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    fireEvent.click(await screen.findByRole("radio", { name: "Giảm 40%" }));
    expect(screen.getByText("Xem cách tính: giảm 40%")).toBeInTheDocument();
    expect(table().getByRole("link", { name: "Tạo khuyến mãi giảm 40% cho lô" })).toHaveAttribute("href", expect.stringContaining("value=40"));
  });

  it("lets the owner start the discount later", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim());
    renderView();
    fireEvent.change(await screen.findByLabelText("Bắt đầu giảm giá"), { target: { value: "7" } });
    expect(table().getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Giữ giá", "Giảm 20%"]);
    expect(table().getByRole("radio", { name: "Giữ giá" })).toBeChecked();
  });

  it("counts what is left as quarantined and asks for the terms when none were stated", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ handling: "QUARANTINE", returnTerms: unstated }));
    renderView();
    expect(await screen.findByText(/còn khoảng 10 sẽ cách ly, hủy khi hết hạn/)).toBeInTheDocument();
    expect(screen.getByText(/chưa khai điều kiện đổi trả cận date, nên đang tính như không trả được/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Khai chính sách đổi trả" })).toHaveAttribute("href", "/purchases/receipts/r1");
    expect(table().getByRole("columnheader", { name: "Vốn mất khi cách ly" })).toBeInTheDocument();
    expect(conclusion().getByText(/khi đó cách ly lô theo số tồn thật/)).toBeInTheDocument();
  });

  it("does not advise a discount when the model does not lift sales", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ responsive: false, recommendedId: null }));
    renderView();
    expect(await screen.findByRole("heading", { name: "Chưa gợi ý mức giảm" })).toBeInTheDocument();
    expect(screen.getByText(/Chưa ước lượng được mức bán tăng thêm khi giảm giá/)).toBeInTheDocument();
    expect(table().getByRole("radio", { name: "Giữ giá" })).toBeChecked();
    expect(table().queryByText("Gợi ý")).not.toBeInTheDocument();
    expect(conclusion().queryByRole("link")).not.toBeInTheDocument();
  });

  it("says keeping the price is best when no discount beats it", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ recommendedId: null }));
    renderView();
    expect(await screen.findByRole("heading", { name: "Giữ giá là tốt nhất" })).toBeInTheDocument();
    expect(conclusion().getByText(/Đến mốc xử lý 14\/12 còn khoảng 25 sản phẩm, sẽ trả nhà cung cấp, hoàn 50% giá vốn: lỗ khoảng 550 ₫/)).toBeInTheDocument();
  });

  it("says nothing needs doing when the lot sells out before the mark", async () => {
    mocks.getLotSimulation.mockResolvedValue(sim({ noPromotion: scenario(0, 1, at(30, 0, 0)), scenarios: [scenario(20, 1, at(0, 30, 0, 20))], recommendedId: null }));
    renderView();
    expect(await screen.findByRole("heading", { name: "Giữ giá, chưa cần khuyến mãi" })).toBeInTheDocument();
    expect(screen.queryByText(/Số còn lại ở mốc mới chỉ là dự kiến/)).not.toBeInTheDocument();
  });

  it("only offers the handling for a lot at its mark: the return slip when the supplier takes it back", async () => {
    mocks.getLotSimulation.mockResolvedValue({
      status: "AT_MARK", today: "2026-12-04", lot: { ...lot, daysToExpiry: 6 }, ...phases, markDay: -4, markDate: "2026-12-14",
      now: { revenue: 0, discountGiven: 0, refund: 900, writeOff: 900, result: -900 },
    });
    renderView();
    const view = within(await screen.findByRole("region", { name: "Đã đến mốc xử lý" }));
    expect(view.getByRole("heading", { name: "Đã đến mốc xử lý: trả nhà cung cấp" })).toBeInTheDocument();
    expect(view.getAllByText("900 ₫", { selector: "dd" })).toHaveLength(2);
    expect(view.getByRole("link", { name: "Lập phiếu trả nhà cung cấp" })).toHaveAttribute("href", "/purchases/returns?lotItemId=lot-1");
    expect(screen.queryByRole("region", { name: "Các mức giảm" })).not.toBeInTheDocument();
  });

  it("sends a lot at its mark that cannot be returned to quarantine, and still allows a return the supplier agrees to", async () => {
    mocks.getLotSimulation.mockResolvedValue({
      status: "AT_MARK", today: "2026-12-04", lot: { ...lot, daysToExpiry: 6 }, ...phases, handling: "QUARANTINE", returnTerms: unstated, markDay: -4, markDate: "2026-12-14",
      now: { revenue: 0, discountGiven: 0, refund: 0, writeOff: 1800, result: -1800 },
    });
    renderView();
    const view = within(await screen.findByRole("region", { name: "Đã đến mốc xử lý" }));
    expect(view.getByRole("link", { name: "Cách ly lô" })).toHaveAttribute("href", "/inventory/lots?focus=lot-1");
    expect(view.getByRole("link", { name: "Lập phiếu trả nếu nhà cung cấp đồng ý nhận lại" })).toHaveAttribute("href", "/purchases/returns?lotItemId=lot-1");
  });

  it("explains why a lot cannot be simulated and still shows the earlier lots and the owner's own threshold", async () => {
    mocks.getLotSimulation.mockResolvedValue({
      status: "UNAVAILABLE", reason: "Dự báo chưa sẵn sàng.", today: "2026-12-04", ...phases, thresholds: { ...phases.thresholds, custom: true },
      lot: { ...lot, earlierLots: [{ lotNumber: "L0", expirationDate: "2026-12-10", quantity: 12 }] },
    });
    renderView();
    expect(await screen.findByText("Dự báo chưa sẵn sàng.")).toBeInTheDocument();
    expect(screen.getByText(/còn 1 lô hết hạn sớm hơn \(L0: 12 sản phẩm, hạn 10\/12\)/)).toBeInTheDocument();
    expect(screen.getByText(/mốc riêng của sản phẩm/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tạo khuyến mãi cho lô" })).toBeInTheDocument();
  });
});
