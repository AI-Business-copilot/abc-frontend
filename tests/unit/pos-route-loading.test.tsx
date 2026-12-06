import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { router } from "@/app/router";

const pending = vi.hoisted(() => {
  let finish!: () => void;
  const ready = new Promise<void>(resolve => { finish = resolve; });
  return { ready, finish };
});
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({
  loading: false, session: { user: { id: "cashier" } },
  profile: { onboardingRequired: false, business: { id: "shop", status: "ACTIVE", membershipStatus: "ACTIVE" } },
}) }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => false }) }));
vi.mock("@/pages/inventory/scrap/scrap-detail-page", async () => {
  await pending.ready;
  return { ScrapDetailPage: () => <h1>Chi tiết phiếu hủy</h1> };
});

it("shows a loading state and opens a deferred inventory screen through its business guard", async () => {
  const navigation = createMemoryRouter(router.routes, { initialEntries: ["/inventory/scrap/scrap-1"] });
  render(<RouterProvider router={navigation} />);
  expect(screen.getByText("Đang tải không gian làm việc…")).toBeInTheDocument();
  await act(async () => pending.finish());
  expect(await screen.findByRole("heading", { name: "Chi tiết phiếu hủy" })).toBeInTheDocument();
  navigation.dispose();
});
