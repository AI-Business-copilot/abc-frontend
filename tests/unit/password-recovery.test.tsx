import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordPage } from "@/pages/auth/reset-password-page";
import { ForgotPasswordPage } from "@/pages/auth/forgot-password-page";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), updatePassword: vi.fn(), sendPasswordReset: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabaseConfigured: true, supabase: { auth: { getSession: mocks.getSession } } }));
vi.mock("@/services/auth.service", () => ({ updatePassword: mocks.updatePassword, sendPasswordReset: mocks.sendPasswordReset }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "recovering-user" } } }, error: null });
  mocks.updatePassword.mockResolvedValue({});
  mocks.sendPasswordReset.mockResolvedValue({});
});

async function fillPassword(password = "NewPassword12!", confirmation = password) {
  fireEvent.change(await screen.findByLabelText("Mật khẩu mới"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Nhập lại mật khẩu mới"), { target: { value: confirmation } });
  fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
}

describe("password recovery form", () => {
  it("updates the password and shows success without an AuthProvider or backend profile", async () => {
    render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>);
    await fillPassword();
    expect(await screen.findByText(/Đã cập nhật mật khẩu thành công/)).toBeInTheDocument();
    expect(mocks.updatePassword).toHaveBeenCalledExactlyOnceWith("NewPassword12!");
    expect(screen.queryByLabelText("Mật khẩu mới")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Quay lại đăng nhập/ })).toHaveAttribute("href", "/login");
  });

  it("waits for session initialization before showing an expired-link warning", async () => {
    let finish!: (value: { data: { session: null }; error: null }) => void;
    mocks.getSession.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>);
    expect(screen.getByText("Đang xác thực liên kết khôi phục…")).toBeInTheDocument();
    expect(screen.queryByText(/Liên kết khôi phục không hợp lệ/)).not.toBeInTheDocument();
    finish({ data: { session: null }, error: null });
    expect(await screen.findByRole("link", { name: "Gửi lại liên kết khôi phục" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText("Mật khẩu mới")).not.toBeInTheDocument();
  });

  it("validates confirmation before updating", async () => {
    render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>);
    await fillPassword("NewPassword12!", "OtherPassword12!");
    expect(screen.getByText("Mật khẩu xác nhận không khớp.")).toBeInTheDocument();
    expect(mocks.updatePassword).not.toHaveBeenCalled();
  });

  it("explains all password requirements and rejects a weak password", async () => {
    render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>);
    await fillPassword("weakpassword12");
    expect(screen.getByText(/Hãy dùng mật khẩu từ 12 ký tự/)).toBeInTheDocument();
    expect(mocks.updatePassword).not.toHaveBeenCalled();
  });

  it("keeps the form available after an update error", async () => {
    mocks.updatePassword.mockRejectedValueOnce(new Error("Mật khẩu đã được sử dụng."));
    render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>);
    await fillPassword();
    expect(await screen.findByText("Mật khẩu đã được sử dụng.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cập nhật mật khẩu" })).toBeEnabled();
    await fillPassword("OtherPassword12!");
    expect(await screen.findByText(/Đã cập nhật mật khẩu thành công/)).toBeInTheDocument();
  });
});

describe("recovery email request", () => {
  it("shows sent confirmation only after the email request succeeds", async () => {
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Email đã đăng ký"), { target: { value: "person@gmail.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi liên kết khôi phục" }));
    expect(await screen.findByText("Hãy mở email và làm theo hướng dẫn để tạo mật khẩu mới.")).toBeInTheDocument();
    expect(mocks.sendPasswordReset).toHaveBeenCalledExactlyOnceWith("person@gmail.com");
  });

  it("shows an email delivery error without claiming that mail was sent", async () => {
    mocks.sendPasswordReset.mockRejectedValue(new Error("Email rate limit exceeded"));
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Email đã đăng ký"), { target: { value: "person@gmail.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi liên kết khôi phục" }));
    expect(await screen.findByText("Email rate limit exceeded")).toBeInTheDocument();
    expect(screen.queryByText("Hãy mở email và làm theo hướng dẫn để tạo mật khẩu mới.")).not.toBeInTheDocument();
  });
});
