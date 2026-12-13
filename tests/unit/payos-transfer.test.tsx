import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { salesApi, type PayosStatus } from "@/api/sales";
import { PayosTransfer } from "@/pages/sales/payos-transfer";

vi.mock("@/api/sales", () => ({ salesApi: { payosStatus: vi.fn(), createPayos: vi.fn(), confirmPayos: vi.fn() } }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") } }));
const pending: PayosStatus = { configured: true, status: "PENDING", payment: { orderCode: 123, amount: 10000, amountPaid: 0, qrCode: "BANK-QR", checkoutUrl: "https://pay.payos.vn/web/link", accountNumber: "0123456789", accountName: "CUA HANG", description: "DH123" } };
beforeEach(() => { vi.mocked(salesApi.payosStatus).mockResolvedValue({ configured: true, status: null, payment: null }); });

it("explains missing configuration and disables QR creation", async () => {
  vi.mocked(salesApi.payosStatus).mockResolvedValue({ configured: false, status: null, payment: null });
  render(<PayosTransfer id="order" disabled={false} onComplete={vi.fn()} />);
  expect(await screen.findByText(/PayOS chưa được cấu hình/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Tạo \/ khôi phục/ })).toBeDisabled();
  expect(salesApi.createPayos).not.toHaveBeenCalled();
});

it("creates and displays the bank QR, amount, account and payment link", async () => {
  vi.mocked(salesApi.createPayos).mockResolvedValue(pending);
  render(<PayosTransfer id="order" disabled={false} onComplete={vi.fn()} />);
  const create = screen.getByRole("button", { name: /Tạo \/ khôi phục/ });
  await waitFor(() => expect(create).toBeEnabled());
  await userEvent.click(create);
  expect(await screen.findByRole("img", { name: /Mã QR chuyển khoản/ })).toHaveAttribute("src", "data:image/png;base64,QR");
  expect(screen.getByText("0123456789")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Mở trang thanh toán/ })).toHaveAttribute("href", pending.payment!.checkoutUrl);
  expect(salesApi.createPayos).toHaveBeenCalledExactlyOnceWith("order");
});

it("keeps the draft on unconfirmed payment and completes only after backend verification", async () => {
  const onComplete = vi.fn();
  vi.mocked(salesApi.payosStatus).mockResolvedValue(pending);
  vi.mocked(salesApi.confirmPayos).mockRejectedValueOnce(new Error("PayOS chưa xác nhận nhận đủ tiền")).mockResolvedValueOnce({ completed: true });
  render(<PayosTransfer id="order" disabled={false} onComplete={onComplete} />);
  await userEvent.click(await screen.findByRole("button", { name: "Kiểm tra & hoàn tất đơn" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("PayOS chưa xác nhận nhận đủ tiền");
  expect(onComplete).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Kiểm tra & hoàn tất đơn" }));
  await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
});

it("restores a payment after a status lookup fails and disables completion for closed links", async () => {
  vi.mocked(salesApi.payosStatus).mockRejectedValue(new Error("Mất kết nối"));
  vi.mocked(salesApi.createPayos).mockResolvedValue({ ...pending, status: "EXPIRED" });
  render(<PayosTransfer id="order" disabled={false} onComplete={vi.fn()} />);
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: /Tạo \/ khôi phục/ }));
  expect(await screen.findByText(/Link thanh toán đã hủy hoặc hết hạn/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Kiểm tra & hoàn tất đơn" })).not.toBeInTheDocument();
});
