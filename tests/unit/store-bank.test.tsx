import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BankSettingsPage } from "@/pages/business/bank-settings-page";
import { BankTransfer } from "@/pages/sales/bank-transfer";
import { bankSettingsApi } from "@/api/bank-settings";
import { salesApi } from "@/api/sales";

const permissions = vi.hoisted(() => ({ isOwner: false }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => permissions }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/api/bank-settings", () => ({ bankSettingsApi: { get: vi.fn(), save: vi.fn() } }));
vi.mock("@/api/sales", () => ({ salesApi: { bankTransferStatus: vi.fn(), createBankTransfer: vi.fn(), checkAutomaticBankTransfer: vi.fn(), confirmBankTransfer: vi.fn() } }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") } }));
beforeEach(() => {
  permissions.isOwner = false;
  vi.mocked(bankSettingsApi.get).mockResolvedValue({ banks: [{ bin: "970436", name: "Vietcombank" }], account: null });
  vi.mocked(bankSettingsApi.save).mockResolvedValue({ saved: true });
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue({ configured: false, ownerNotified: true, payment: null });
});

it("staff cannot see the settings form or fetch the private bank endpoint", () => {
  render(<BankSettingsPage />);
  expect(screen.getByRole("alert")).toHaveTextContent("Chỉ chủ cửa hàng");
  expect(screen.queryByLabelText("Số tài khoản")).not.toBeInTheDocument();
  expect(bankSettingsApi.get).not.toHaveBeenCalled();
});

it("owner can save their bank account only after confirming recipient details", async () => {
  permissions.isOwner = true;
  render(<BankSettingsPage />);
  await userEvent.selectOptions(await screen.findByLabelText("Ngân hàng"), "970436");
  expect(screen.queryByLabelText("Client ID")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Checksum Key")).not.toBeInTheDocument();
  expect(screen.queryByText("Kết nối xác nhận tiền tự động")).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Số tài khoản"), "0011001234567");
  await userEvent.type(screen.getByLabelText("Tên chủ tài khoản"), "NGUYEN VAN A");
  const save = screen.getByRole("button", { name: "Lưu tài khoản nhận tiền" });
  expect(save).toBeDisabled();
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(save);
  await waitFor(() => expect(bankSettingsApi.save).toHaveBeenCalledWith({ bankBin: "970436", accountNumber: "0011001234567", accountName: "NGUYEN VAN A" }));
  expect(await screen.findByText(/Đã lưu tài khoản nhận tiền/)).toBeInTheDocument();
});

it("missing bank automatically requests owner setup; staff see no link to edit settings", async () => {
  render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={vi.fn()} /></MemoryRouter>);
  expect(await screen.findByText(/Đã gửi thông báo đến chủ cửa hàng/)).toBeInTheDocument();
  expect(salesApi.createBankTransfer).toHaveBeenCalledWith("order-a");
  expect(screen.queryByRole("link", { name: /Thêm tài khoản/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /hoàn tất đơn/ })).not.toBeInTheDocument();
});

afterEach(() => { vi.useRealTimers(); });

it("cashier sees an automatically monitored QR with no receipt checkbox or manual completion", async () => {
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue({ configured: true, ownerNotified: false, status: "PENDING", payment: { qrCode: "BANK-QR", amount: "176000", reference: "DH123" } });
  render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={vi.fn()} /></MemoryRouter>);
  expect(await screen.findByRole("img", { name: /Mã QR chuyển khoản/ })).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /hoàn tất đơn/ })).not.toBeInTheDocument();
  expect(screen.getByText(/Đang tự kiểm tra thanh toán/)).toBeInTheDocument();
});

it("a partial transfer hides the full-amount QR and cannot complete the order", async () => {
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue({ configured: true, ownerNotified: false, status: "PENDING", payment: { qrCode: "BANK-QR", amount: "176000", reference: "DH123", amountPaid: 100000, amountRemaining: 76000 } });
  const completed = vi.fn();
  render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={completed} /></MemoryRouter>);
  expect(await screen.findByText("Đã nhận một phần tiền")).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(completed).not.toHaveBeenCalled();
});

it("a recovered provider link remains usable when the create response containing QR was lost", async () => {
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue({ configured: true, ownerNotified: false, status: "PENDING", payment: { qrCode: "", amount: "176000", reference: "DH123", checkoutUrl: "https://pay.payos.vn/web/link" } });
  render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={vi.fn()} /></MemoryRouter>);
  expect(await screen.findByRole("link", { name: "Mở trang thanh toán" })).toHaveAttribute("href", "https://pay.payos.vn/web/link");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

it("server-confirmed payment automatically completes exactly once without employee action", async () => {
  vi.useFakeTimers();
  const pending = { configured: true, ownerNotified: false, status: "PENDING" as const, payment: { qrCode: "BANK-QR", amount: "176000", reference: "DH123" } };
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue(pending);
  vi.mocked(salesApi.checkAutomaticBankTransfer).mockResolvedValue({ ...pending, status: "PAID", completed: true });
  const completed = vi.fn();
  await act(async () => { render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={completed} /></MemoryRouter>); });
  expect(completed).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(completed).toHaveBeenCalledOnce();
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(completed).toHaveBeenCalledOnce();
  expect(salesApi.confirmBankTransfer).not.toHaveBeenCalled();
});

it("failed verification never completes a sale and automatically retries", async () => {
  vi.useFakeTimers();
  const pending = { configured: true, ownerNotified: false, status: "PENDING" as const, payment: { qrCode: "BANK-QR", amount: "176000", reference: "DH123" } };
  vi.mocked(salesApi.createBankTransfer).mockResolvedValue(pending);
  vi.mocked(salesApi.checkAutomaticBankTransfer).mockRejectedValueOnce(new Error("Provider unavailable")).mockResolvedValueOnce({ ...pending, status: "PAID", completed: true });
  const completed = vi.fn();
  await act(async () => { render(<MemoryRouter><BankTransfer id="order-a" disabled={false} onComplete={completed} /></MemoryRouter>); });
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("alert")).toHaveTextContent("Provider unavailable"); expect(completed).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(completed).toHaveBeenCalledOnce();
});
