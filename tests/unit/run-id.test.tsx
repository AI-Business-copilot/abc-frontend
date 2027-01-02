import { describe, expect, it, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ForecastInfo } from "@/pages/ai-insights/today/forecast-tab";
import type { TechView } from "@/pages/ai-insights/today/forecast-summary";

const view = (id: string): TechView => ({ cutoff: "28/12/2026", empty: null, facts: [], note: null, saved: null, savedWhat: "Kết quả dự báo", previous: null, runId: id, warnings: [] });
const open = () => fireEvent.click(screen.getByRole("button", { name: /Xem thông tin kỹ thuật/ }));

describe("the run id of the forecast information block", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const withClipboard = (writeText: (text: string) => Promise<void>) =>
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

  it("shows the id whole and says it is copied only once the copy succeeded", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    withClipboard(writeText);
    render(<ForecastInfo tech={view("3e29c036-d5d6-4c62-a73c-589c19eed942")} variantId="v-1" />);
    open();
    expect(screen.getByText("3e29c036-d5d6-4c62-a73c-589c19eed942").tagName).toBe("CODE");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByRole("button", { name: "Đã sao chép" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Đã sao chép mã lần phân tích.");
    expect(writeText).toHaveBeenCalledWith("3e29c036-d5d6-4c62-a73c-589c19eed942");
  });

  it("says so when the copy fails, and keeps the button as it was", async () => {
    withClipboard(() => Promise.reject(new Error("denied")));
    render(<ForecastInfo tech={view("run-1")} variantId="v-1" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Không sao chép được. Hãy chọn và sao chép mã thủ công."));
    expect(screen.getByRole("button", { name: "Sao chép" })).toBeInTheDocument();
  });

  it("starts over for another product or forecast, even with the same run id", async () => {
    withClipboard(() => Promise.resolve());
    const { rerender } = render(<ForecastInfo tech={view("run-1")} variantId="v-1" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByRole("button", { name: "Đã sao chép" })).toBeInTheDocument();
    // Another product of the same run: folded again, and the button and its message are back to the start.
    rerender(<ForecastInfo tech={view("run-1")} variantId="v-2" />);
    expect(screen.queryByText("run-1")).not.toBeInTheDocument();
    open();
    expect(screen.getByRole("button", { name: "Sao chép" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    // The same product with a newer forecast starts over too.
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByRole("button", { name: "Đã sao chép" })).toBeInTheDocument();
    rerender(<ForecastInfo tech={{ ...view("run-2") }} variantId="v-2" />);
    expect(screen.queryByText("run-2")).not.toBeInTheDocument();
  });
});
