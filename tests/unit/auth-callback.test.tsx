import { StrictMode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CallbackPage } from "@/pages/auth/callback-page";
import { completeAuthCallback, hasAuthCallbackParams } from "@/services/auth-callback.service";

const mocks = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), setSession: vi.fn(), exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), onAuthStateChange: vi.fn() },
  getApplicationProfile: vi.fn(), acceptInvitation: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: mocks.auth } }));
vi.mock("@/services/auth.service", () => ({ getApplicationProfile: mocks.getApplicationProfile }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ refreshProfile: mocks.getApplicationProfile }) }));
vi.mock("@/services/business.service", () => ({ acceptInvitation: mocks.acceptInvitation }));

const session = { access_token: "verified-token", user: { id: "recovery-user" } };
const success = { data: { session }, error: null };
const callback = (suffix = "") => new URL(`http://localhost/auth/callback${suffix}`);

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/login");
  mocks.auth.getSession.mockResolvedValue(success);
  mocks.auth.setSession.mockResolvedValue(success);
  mocks.auth.exchangeCodeForSession.mockResolvedValue(success);
  mocks.auth.verifyOtp.mockResolvedValue(success);
  mocks.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mocks.getApplicationProfile.mockResolvedValue({ onboardingRequired: false });
  mocks.acceptInvitation.mockResolvedValue({ membership: null });
});

describe("auth callback verification", () => {
  it("accepts a recovery fragment without an existing session or PKCE verifier", async () => {
    mocks.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await completeAuthCallback(callback("#access_token=new-token&refresh_token=new-refresh&type=recovery")))
      .toEqual({ session, isRecovery: true });
    expect(mocks.auth.setSession).toHaveBeenCalledExactlyOnceWith({ access_token: "new-token", refresh_token: "new-refresh" });
    expect(mocks.auth.getSession).not.toHaveBeenCalled();
    expect(mocks.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("recognizes old PKCE recovery links from the PASSWORD_RECOVERY event", async () => {
    mocks.auth.exchangeCodeForSession.mockImplementation(async () => {
      mocks.auth.onAuthStateChange.mock.calls[0][0]("PASSWORD_RECOVERY", session);
      return success;
    });
    expect((await completeAuthCallback(callback("?code=one-time-code"))).isRecovery).toBe(true);
    expect(mocks.auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("one-time-code");
  });

  it("continues to accept old mode=recovery links", async () => {
    expect((await completeAuthCallback(callback("?mode=recovery&code=old-code"))).isRecovery).toBe(true);
  });

  it("preserves the PKCE verifier slot after the browser URL is cleared", async () => {
    await completeAuthCallback(callback("?code=oauth-code&sb_flow_id=flow-slot"));
    expect(mocks.auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("oauth-code", { flowId: "flow-slot" });
  });

  it("verifies a custom email token hash", async () => {
    expect((await completeAuthCallback(callback("?token_hash=email-hash&type=recovery"))).isRecovery).toBe(true);
    expect(mocks.auth.verifyOtp).toHaveBeenCalledExactlyOnceWith({ token_hash: "email-hash", type: "recovery" });
  });

  it.each(["?", "#"])("rejects an expired link in %s even with a stored session", async separator => {
    await expect(completeAuthCallback(callback(`${separator}error=access_denied&error_code=otp_expired&error_description=Expired`)))
      .rejects.toThrow("Liên kết khôi phục không hợp lệ hoặc đã hết hạn");
    expect(mocks.auth.getSession).not.toHaveBeenCalled();
    expect(mocks.auth.setSession).not.toHaveBeenCalled();
  });

  it("does not fall back to an unrelated stored session after verification fails", async () => {
    mocks.auth.setSession.mockResolvedValue({ data: { session: null }, error: new Error("Invalid recovery token") });
    await expect(completeAuthCallback(callback("#access_token=invalid&refresh_token=invalid&type=recovery")))
      .rejects.toThrow("Invalid recovery token");
    expect(mocks.auth.getSession).not.toHaveBeenCalled();
  });

  it("rejects incomplete credentials rather than using the stored session", async () => {
    await expect(completeAuthCallback(callback("#access_token=token&type=recovery"))).rejects.toThrow("không hợp lệ");
    expect(mocks.auth.getSession).not.toHaveBeenCalled();
  });

  it("explains how to recover an old PKCE link opened in another browser", async () => {
    mocks.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: { code: "pkce_code_verifier_not_found" } });
    await expect(completeAuthCallback(callback("?code=old-code"))).rejects.toThrow("yêu cầu email khôi phục mới");
  });

  it("rejects a callback without a verified or stored session", async () => {
    mocks.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(completeAuthCallback(callback())).rejects.toThrow("Không tìm thấy phiên đăng nhập");
  });

  it.each(["?code=oauth-code", "#access_token=token&type=recovery", "#error_code=otp_expired", "?token_hash=hash&type=recovery"])
    ("recognizes auth redirects that fall back to Site URL: %s", suffix => {
      expect(hasAuthCallbackParams(new URL(`http://localhost/${suffix}`))).toBe(true);
    });

  it("does not treat a normal landing-page anchor as authentication", () => {
    expect(hasAuthCallbackParams(new URL("http://localhost/#pos"))).toBe(false);
  });
});

function openCallback(path: string) {
  const router = createMemoryRouter([
    { path: "/auth/callback", element: <CallbackPage /> },
    { path: "/reset-password", element: <h1>Reset form</h1> },
    { path: "/app", element: <h1>Workspace</h1> },
    { path: "/onboarding", element: <h1>Onboarding</h1> },
    { path: "/forgot-password", element: <h1>Resend recovery</h1> },
  ], { initialEntries: [path] });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return router;
}

describe("callback page navigation", () => {
  it("consumes a recovery code once in StrictMode and skips the profile API", async () => {
    mocks.auth.exchangeCodeForSession.mockImplementation(async () => {
      mocks.auth.onAuthStateChange.mock.calls[0][0]("PASSWORD_RECOVERY", session);
      return success;
    });
    const router = openCallback("/auth/callback?code=one-time-code");
    expect(await screen.findByRole("heading", { name: "Reset form" })).toBeInTheDocument();
    expect(mocks.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mocks.getApplicationProfile).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
    router.dispose();
  });

  it("offers a new email when the link is expired", async () => {
    const router = openCallback("/auth/callback#error=access_denied&error_code=otp_expired");
    expect(await screen.findByText(/Liên kết khôi phục không hợp lệ/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gửi lại liên kết khôi phục" }));
    expect(await screen.findByRole("heading", { name: "Resend recovery" })).toBeInTheDocument();
    expect(mocks.getApplicationProfile).not.toHaveBeenCalled();
    router.dispose();
  });

  it.each([false, true])("preserves the Google/email login destination (onboarding=%s)", async onboardingRequired => {
    mocks.getApplicationProfile.mockResolvedValue({ onboardingRequired, user: { emailVerified: true } });
    const router = openCallback("/auth/callback?code=google-code");
    expect(await screen.findByRole("heading", { name: onboardingRequired ? "Onboarding" : "Workspace" })).toBeInTheDocument();
    expect(mocks.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    router.dispose();
  });

  it("accepts an invitation once in StrictMode", async () => {
    const router = openCallback("/auth/callback?invitation_token=invite-token&code=invite-code");
    expect(await screen.findByRole("heading", { name: "Workspace" })).toBeInTheDocument();
    expect(mocks.acceptInvitation).toHaveBeenCalledExactlyOnceWith("invite-token");
    expect(mocks.getApplicationProfile).toHaveBeenCalledTimes(1);
    expect(router.state.location.search).toBe("?invitation=accepted");
    router.dispose();
  });

  it("joins a verified employee when the redirect lost its invitation token", async () => {
    mocks.getApplicationProfile
      .mockResolvedValueOnce({ onboardingRequired: true, user: { emailVerified: true } })
      .mockResolvedValue({ onboardingRequired: false });
    mocks.acceptInvitation.mockResolvedValue({ membership: { id: "employee", role: "STAFF" } });
    const router = openCallback("/auth/callback#access_token=employee-token&refresh_token=employee-refresh&type=invite");
    expect(await screen.findByRole("heading", { name: "Workspace" })).toBeInTheDocument();
    expect(mocks.acceptInvitation).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.getApplicationProfile).toHaveBeenCalledTimes(2);
    expect(router.state.location.search).toBe("?invitation=accepted");
    router.dispose();
  });

  it("shows an unavailable invitation instead of owner onboarding", async () => {
    mocks.getApplicationProfile.mockResolvedValue({ onboardingRequired: true, user: { emailVerified: true } });
    const router = openCallback("/auth/callback#access_token=employee-token&refresh_token=employee-refresh&type=invite");
    expect(await screen.findByText(/Lời mời không còn hiệu lực/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/auth/callback");
    router.dispose();
  });
});
