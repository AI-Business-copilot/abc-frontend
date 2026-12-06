import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SkuThresholdDetail, SkuThresholdLimits } from "@/api/ai-insights";
import { SkuThresholdEditor, SkuThresholdsPanel } from "@/pages/ai-insights/today/sku-thresholds";
import { checkFields, fieldsOf, thresholdsText } from "@/pages/ai-insights/today/sku-thresholds-model";

const api = vi.hoisted(() => ({
  run: vi.fn(), skuThresholds: vi.fn(), searchSkuVariants: vi.fn(), skuThreshold: vi.fn(), saveSkuThreshold: vi.fn(), deleteSkuThreshold: vi.fn(),
}));
vi.mock("@/api/ai-insights", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/api/ai-insights")>()), aiInsightsApi: api }));

const DEFAULTS = { planDays: 180, discountDays: 90, clearanceDays: 30 };
const LIMITS: SkuThresholdLimits = { planDays: { min: 30, max: 365 }, discountDays: { min: 15, max: 364 }, clearanceDays: { min: 8, max: 120 } };
const none: Record<"planDays" | "discountDays" | "clearanceDays", number | null> = { planDays: null, discountDays: null, clearanceDays: null };
const detail = (override: Partial<typeof none> = {}, extra: Partial<SkuThresholdDetail> = {}): SkuThresholdDetail => ({
  variantId: "v1", sku: "KEM-1", productName: "Kem dưỡng", override: { ...none, ...override }, defaults: DEFAULTS, limits: LIMITS, updatedAt: null,
  effective: { ...DEFAULTS, ...Object.fromEntries(Object.entries(override).filter(([, value]) => value !== null)) } as SkuThresholdDetail["effective"], ...extra,
});

describe("checking a SKU's thresholds", () => {
  const check = (fields: Partial<ReturnType<typeof fieldsOf>>) => checkFields({ planDays: "", discountDays: "", clearanceDays: "", ...fields }, DEFAULTS, LIMITS);

  it("turns the filled boxes into the thresholds to send and leaves the empty ones out", () => {
    expect(check({ clearanceDays: "14" })).toEqual({ errors: {}, values: { clearanceDays: 14 } });
    expect(check({ planDays: "120", discountDays: " 60 " }).values).toEqual({ planDays: 120, discountDays: 60 });
    expect(fieldsOf({ planDays: 60, discountDays: null, clearanceDays: 14 })).toEqual({ planDays: "60", discountDays: "", clearanceDays: "14" });
  });

  it("explains a wrong value with its range and refuses all-empty boxes", () => {
    expect(check({ planDays: "10" }).errors.planDays).toBe("Nhập từ 30 đến 365 ngày.");
    expect(check({ clearanceDays: "1,5" }).errors.clearanceDays).toMatch(/số nguyên/);
    expect(check({}).errors.form).toMatch(/ít nhất một mốc/);
    expect(check({ planDays: "10" }).values).toBeNull();
  });

  it("keeps the three thresholds in order together with the shop's defaults, and says which one is a default", () => {
    expect(check({ discountDays: "200" }).errors.discountDays).toBe("Mốc giảm giá 200 ngày phải ít hơn mốc lên kế hoạch (mặc định của cửa hàng) 180 ngày.");
    expect(check({ clearanceDays: "100" }).errors.clearanceDays).toBe("Mốc xử lý 100 ngày phải ít hơn mốc giảm giá (mặc định của cửa hàng) 90 ngày.");
    expect(check({ planDays: "60", discountDays: "40", clearanceDays: "20" }).values).toEqual({ planDays: 60, discountDays: 40, clearanceDays: 20 });
    expect(thresholdsText({ planDays: 60, discountDays: 40, clearanceDays: 20 })).toBe("lên kế hoạch ≤60 ngày · giảm giá ≤40 · xử lý ≤20");
  });
});

describe("editing a SKU's thresholds", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.run.mockResolvedValue({ findings: 1, created: 0, resolved: 0, updated: 1 });
  });

  it("shows the defaults as hints, saves only what was filled in and offers to analyse again", async () => {
    api.skuThreshold.mockResolvedValue(detail());
    api.saveSkuThreshold.mockResolvedValue(detail({ clearanceDays: 14 }));
    render(<SkuThresholdEditor variantId="v1" />);
    expect(await screen.findByText("Kem dưỡng")).toBeInTheDocument();
    expect(screen.getByLabelText("Mốc xử lý khi còn")).toHaveAttribute("placeholder", "30");
    expect(screen.getByRole("button", { name: "Lưu mốc riêng" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Dùng mốc mặc định" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Mốc xử lý khi còn"), { target: { value: "14" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu mốc riêng" }));
    await waitFor(() => expect(api.saveSkuThreshold).toHaveBeenCalledWith("v1", { clearanceDays: 14 }));
    expect(await screen.findByText(/Đã lưu\. Mốc mới được áp dụng từ lần phân tích kế tiếp\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Phân tích lại ngay" }));
    expect(await screen.findByText("Đã phân tích lại theo mốc mới.")).toBeInTheDocument();
    expect(api.run).toHaveBeenCalledTimes(1);
  });

  it("previews the three stages with the thresholds typed, the shop's defaults filling the rest", async () => {
    api.skuThreshold.mockResolvedValue(detail());
    render(<SkuThresholdEditor variantId="v1" />);
    const preview = within(await screen.findByRole("list", { name: "Xem trước các giai đoạn" }));
    expect(preview.getByText(/còn 91–180 ngày/)).toBeInTheDocument();
    expect(preview.getByText(/còn 31–90 ngày/)).toBeInTheDocument();
    expect(screen.getByText(/Mặc định: 90 ngày \(3 tháng\) · cho phép 15 – 364/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mốc xử lý khi còn"), { target: { value: "14" } });
    expect(preview.getByText(/còn 15–90 ngày/)).toBeInTheDocument();
    expect(preview.getByText(/còn 14 ngày trở xuống/)).toBeInTheDocument();
  });

  it("blocks a threshold that breaks the order before asking the server, and goes back to the defaults on request", async () => {
    api.skuThreshold.mockResolvedValue(detail({ clearanceDays: 14 }));
    api.deleteSkuThreshold.mockResolvedValue(undefined);
    render(<SkuThresholdEditor variantId="v1" />);
    await screen.findByText("Kem dưỡng");
    expect(screen.getByLabelText("Mốc xử lý khi còn")).toHaveValue("14");
    fireEvent.change(screen.getByLabelText("Nên giảm giá khi còn"), { target: { value: "200" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Mốc giảm giá 200 ngày phải ít hơn mốc lên kế hoạch (mặc định của cửa hàng) 180 ngày.");
    expect(screen.getByRole("button", { name: "Lưu mốc riêng" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Dùng mốc mặc định" }));
    await waitFor(() => expect(api.deleteSkuThreshold).toHaveBeenCalledWith("v1"));
    expect(api.saveSkuThreshold).not.toHaveBeenCalled();
  });

  it("shows the server's refusal and keeps what was typed", async () => {
    api.skuThreshold.mockResolvedValue(detail());
    api.saveSkuThreshold.mockRejectedValue(new Error("Mốc xử lý phải ít hơn mốc giảm giá."));
    render(<SkuThresholdEditor variantId="v1" />);
    await screen.findByText("Kem dưỡng");
    fireEvent.change(screen.getByLabelText("Mốc xử lý khi còn"), { target: { value: "14" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu mốc riêng" }));
    expect(await screen.findByText("Mốc xử lý phải ít hơn mốc giảm giá.")).toBeInTheDocument();
    expect(screen.getByLabelText("Mốc xử lý khi còn")).toHaveValue("14");
  });
});

describe("the list of SKUs with their own thresholds", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.skuThreshold.mockResolvedValue(detail({ planDays: 60, discountDays: 40, clearanceDays: 20 }));
  });

  it("lists each SKU with what applies to it and opens the editor", async () => {
    api.skuThresholds.mockResolvedValue({ defaults: DEFAULTS, limits: LIMITS, items: [detail({ planDays: 60, discountDays: 40, clearanceDays: 20 })] });
    render(<SkuThresholdsPanel />);
    expect(await screen.findByText("Kem dưỡng")).toBeInTheDocument();
    expect(screen.getByText(/Mốc mặc định của cửa hàng: lên kế hoạch ≤180 ngày · giảm giá ≤90 · xử lý ≤30/)).toBeInTheDocument();
    expect(screen.getByText("lên kế hoạch ≤60 ngày · giảm giá ≤40 · xử lý ≤20")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sửa" }));
    expect(await screen.findByLabelText("Nên giảm giá khi còn")).toHaveValue("40");
  });

  it("says so when no SKU has its own thresholds, and finds a lot-tracking product to give it some", async () => {
    api.skuThresholds.mockResolvedValue({ defaults: DEFAULTS, limits: LIMITS, items: [] });
    api.searchSkuVariants.mockResolvedValue({ items: [{ variantId: "v1", sku: "KEM-1", productName: "Kem dưỡng", hasOverride: false }] });
    api.skuThreshold.mockResolvedValue(detail());
    render(<SkuThresholdsPanel />);
    expect(await screen.findByText(/Chưa có sản phẩm nào đặt mốc riêng/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Thêm sản phẩm"), { target: { value: "kem" } });
    fireEvent.click(screen.getByRole("button", { name: "Tìm" }));
    const row = within((await screen.findByText("Kem dưỡng")).closest(".st-sku-result") as HTMLElement);
    expect(api.searchSkuVariants).toHaveBeenCalledWith("kem");
    fireEvent.click(row.getByRole("button", { name: "Đặt mốc riêng" }));
    expect(await screen.findByLabelText("Bắt đầu lên kế hoạch khi còn")).toHaveAttribute("placeholder", "180");
  });
});
