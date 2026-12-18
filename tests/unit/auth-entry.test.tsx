import type { ReactNode } from "react";
import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { router } from "@/app/router";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), setSession: vi.fn(), getApplicationProfile: vi.fn() }));
vi.mock("@/app/router", async () => {
  const { createMemoryRouter } = await import("react-router-dom");
  const { CallbackPage } = await import("@/pages/auth/callback-page");
  return { router: createMemoryRouter([
    { path: "/auth/callback", element: <CallbackPage /> },
    { path: "/reset-password", element: <h1>Recovered password form</h1> },
    { path: "/", element: <h1>Landing page</h1> },
  ]) };
});
vi.mock("@/hooks/use-auth", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({ refreshProfile: mocks.getApplicationProfile }),
}));
vi.mock("@/components/common/confirm-provider", () => ({ ConfirmProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: mocks.getSession, setSession: mocks.setSession } } }));
vi.mock("@/services/auth.service", () => ({ getApplicationProfile: mocks.getApplicationProfile }));
vi.mock("@/services/business.service", () => ({ acceptInvitation: vi.fn() }));

beforeEach(async () => {
  vi.resetAllMocks();
  mocks.setSession.mockResolvedValue({ data: { session: { user: { id: "recovering-user" } } }, error: null });
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
  await router.navigate("/");
});

it.each(["/", "/reset-password"])("recovers the full email fragment when Supabase returns to %s", async pathname => {
  window.history.replaceState(null, "", `${pathname}#access_token=email-token&refresh_token=email-refresh&type=recovery`);
  render(<StrictMode><Providers /></StrictMode>);
  expect(await screen.findByRole("heading", { name: "Recovered password form" })).toBeInTheDocument();
  expect(mocks.setSession).toHaveBeenCalledExactlyOnceWith({ access_token: "email-token", refresh_token: "email-refresh" });
  expect(mocks.getApplicationProfile).not.toHaveBeenCalled();
  expect(window.location.hash).toBe("");
});
