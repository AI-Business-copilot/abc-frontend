import { describe, expect, it, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RunId } from "@/pages/ai-insights/today/forecast-tab";

describe("the run id of the technical block", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const withClipboard = (writeText: (text: string) => Promise<void>) =>
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

  it("shows the id whole and says it is copied only once the copy succeeded", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    withClipboard(writeText);
    render(<RunId id="3e29c036-d5d6-4c62-a73c-589c19eed942" />);
    expect(screen.getByText("3e29c036-d5d6-4c62-a73c-589c19eed942").tagName).toBe("CODE");
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(await screen.findByRole("button", { name: "Đã sao chép" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("3e29c036-d5d6-4c62-a73c-589c19eed942");
  });

  it("says so when the copy fails, and keeps the button as it was", async () => {
    withClipboard(() => Promise.reject(new Error("denied")));
    render(<RunId id="run-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Sao chép" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Không sao chép được. Hãy chọn và sao chép mã thủ công."));
    expect(screen.getByRole("button", { name: "Sao chép" })).toBeInTheDocument();
  });
});
