import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

import type { AnswerV2, AssistantMessage, Catalog } from "@/api/assistant";
import { AssistantPage } from "@/pages/ai-insights/assistant/qa-page";

const mocks = vi.hoisted(() => ({
  getCatalog: vi.fn(), lookupItems: vi.fn(), matchQuestion: vi.fn(), askQuestion: vi.fn(), createConversation: vi.fn(), getConversation: vi.fn(),
  listConversations: vi.fn(), deleteConversation: vi.fn(), getOpenAiConsent: vi.fn(), setOpenAiConsent: vi.fn(),
}));
vi.mock("@/api/assistant", async (original) => ({ ...(await original<typeof import("@/api/assistant")>()), ...mocks }));
vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-permissions", () => ({ usePermissions: () => ({ isOwner: true }) }));

const period = { key: "period" as const, label: "Kỳ", default: "last_7_days", options: [{ value: "today", label: "Hôm nay" }, { value: "last_7_days", label: "7 ngày qua" }, { value: "last_30_days", label: "30 ngày qua" }] };
const catalog: Catalog = {
  groups: [{ id: "sales", label: "Bán hàng" }, { id: "inventory", label: "Tồn kho" }, { id: "help", label: "Tìm chức năng" }],
  intents: [
    { id: "sales.revenue", group: "sales", title: "Doanh thu", questions: ["Doanh thu {period} là bao nhiêu?", "{period} bán được bao nhiêu tiền?"], slots: [period] },
    { id: "sales.top_products", group: "sales", title: "Sản phẩm bán chạy nhất", questions: ["Top {topN} sản phẩm bán chạy {period}"], slots: [period, { key: "topN", label: "Số dòng", default: "5", options: [{ value: "5", label: "Top 5" }, { value: "10", label: "Top 10" }] }] },
    { id: "inventory.item", group: "inventory", title: "Tồn kho của một mã hàng", questions: ["{item} còn bao nhiêu hàng?"], slots: [{ key: "item", label: "Mã hàng", required: true }] },
    { id: "help.promotion", group: "help", title: "Tạo khuyến mãi ở đâu", questions: ["Tạo khuyến mãi ở đâu?"], slots: [] },
  ],
};

const answer = (overrides: Partial<AnswerV2> = {}): AnswerV2 => ({
  version: 2, intent: "sales.revenue", title: "Doanh thu", headline: "Doanh thu thuần 7 ngày qua là 12,4 triệu ₫, tăng 24% so với kỳ liền trước.", tone: "good",
  kpis: [{ label: "Doanh thu thuần", value: "12,4 triệu ₫", sub: "Kỳ trước: 10 triệu ₫ · +24%" }],
  table: { columns: [{ key: "name", label: "Sản phẩm" }, { key: "revenue", label: "Doanh thu", kind: "money" }, { key: "change", label: "So với kỳ trước", kind: "change" }], rows: [{ name: "Áo thun", revenue: 5000000, change: "+10%" }, { name: "Quần jeans", revenue: 2000000, change: "-5%" }], total: 7, link: { label: "Xem tất cả sản phẩm", to: "/app/sales-results?tab=products" } },
  basis: { sources: ["Đơn hàng đã hoàn tất tại quầy"], period: "7 ngày qua (23/11/2026 – 29/11/2026)", asOf: "2026-11-30T05:00:00Z", notes: ["Số bán chưa trừ hàng trả."] },
  actions: [{ label: "Xem phân tích bán hàng", to: "/app/sales-results" }],
  followUps: [{ label: "Xem hôm nay", intent: "sales.revenue", slots: { period: "today" } }],
  ...overrides,
});
const exchange = (id: string, question: string, evidence: AssistantMessage["evidence"], content = "Trả lời"): AssistantMessage[] => [
  { id: `${id}-q`, role: "user", content: question, evidence: null, createdAt: "2026-11-30T05:00:00Z" },
  { id: `${id}-a`, role: "assistant", content, evidence, createdAt: "2026-11-30T05:00:01Z" },
];

const renderPage = () => render(<MemoryRouter><AssistantPage /></MemoryRouter>);

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getCatalog.mockResolvedValue(catalog);
  mocks.listConversations.mockResolvedValue({ items: [], page: 1, hasMore: false });
  mocks.getOpenAiConsent.mockResolvedValue({ enabled: false });
  mocks.createConversation.mockResolvedValue({ id: "c1", createdAt: "2026-11-30T05:00:00Z", updatedAt: "2026-11-30T05:00:00Z" });
  mocks.askQuestion.mockImplementation(async () => ({ messages: exchange("m1", "Doanh thu 7 ngày qua là bao nhiêu?", answer()) }));
  mocks.lookupItems.mockResolvedValue({ items: [{ id: "v1", sku: "AT-1", name: "Áo thun", isActive: true }, { id: "v2", sku: "QJ-1", name: "Quần jeans", isActive: false }], page: 1, hasMore: false });
});

it("offers ready-made questions by topic, already worded with their default values", async () => {
  renderPage();
  expect(await screen.findByRole("button", { name: /Bán hàng/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /Doanh thu 7 ngày qua là bao nhiêu\?/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Top 5 sản phẩm bán chạy 7 ngày qua/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Tồn kho/ }));
  expect(screen.getByRole("button", { name: /Sản phẩm đã chọn còn bao nhiêu hàng\?/ })).toBeInTheDocument();
});

it("asks a ready-made question with the chosen values and shows the answer with its basis and next steps", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Top 5 sản phẩm bán chạy/ }));
  fireEvent.change(screen.getByLabelText("Kỳ"), { target: { value: "last_30_days" } });
  fireEvent.change(screen.getByLabelText("Số dòng"), { target: { value: "10" } });
  expect(screen.getByText("Top 10 sản phẩm bán chạy 30 ngày qua")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xem câu trả lời" }));
  expect(await screen.findByRole("heading", { name: /Doanh thu thuần 7 ngày qua là 12,4 triệu ₫/ })).toBeInTheDocument();
  expect(mocks.createConversation).toHaveBeenCalledTimes(1);
  expect(mocks.askQuestion).toHaveBeenCalledWith("c1", { intent: "sales.top_products", slots: { period: "last_30_days", topN: "10" }, question: "Top 10 sản phẩm bán chạy 30 ngày qua" });
  const card = within(screen.getByRole("article", { name: /Câu hỏi: / }));
  expect(card.getByText("5.000.000 ₫")).toBeInTheDocument();
  expect(card.getByText("+10%")).toHaveClass("up");
  expect(card.getByText("-5%")).toHaveClass("down");
  expect(card.getByText("Hiển thị 2 trên 7 dòng.", { exact: false })).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Xem tất cả sản phẩm" })).toHaveAttribute("href", "/app/sales-results?tab=products");
  expect(card.getByRole("link", { name: "Xem phân tích bán hàng" })).toHaveAttribute("href", "/app/sales-results");
  fireEvent.click(card.getByText("Căn cứ của câu trả lời"));
  expect(card.getByText("Đơn hàng đã hoàn tất tại quầy")).toBeInTheDocument();
  expect(card.getByText("Số bán chưa trừ hàng trả.")).toBeInTheDocument();
  expect(screen.queryByText(/giả lập|synthetic/i)).not.toBeInTheDocument();
});

it("asks a follow-up in the same conversation using the values the answer proposes", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Doanh thu 7 ngày qua là bao nhiêu\?/ }));
  fireEvent.click(screen.getByRole("button", { name: "Xem câu trả lời" }));
  fireEvent.click(await screen.findByRole("button", { name: "Xem hôm nay" }));
  await waitFor(() => expect(mocks.askQuestion).toHaveBeenCalledTimes(2));
  expect(mocks.askQuestion).toHaveBeenLastCalledWith("c1", { intent: "sales.revenue", slots: { period: "today" }, question: undefined });
  expect(mocks.createConversation).toHaveBeenCalledTimes(1);
});

it("needs a product before asking about one, and offers to search for it", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Tồn kho/ }));
  fireEvent.click(screen.getByRole("button", { name: /còn bao nhiêu hàng/ }));
  const run = screen.getByRole("button", { name: "Xem câu trả lời" });
  expect(run).toBeDisabled();
  expect(screen.getByText("Cần chọn: Mã hàng.")).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: /Áo thun/ }));
  expect(screen.getByText("Áo thun (AT-1) còn bao nhiêu hàng?")).toBeInTheDocument();
  expect(run).toBeEnabled();
  fireEvent.click(run);
  await waitFor(() => expect(mocks.askQuestion).toHaveBeenCalledWith("c1", { intent: "inventory.item", slots: { item: "v1" }, question: "Áo thun (AT-1) còn bao nhiêu hàng?" }));
});

it("runs a question with nothing to choose straight away", async () => {
  mocks.askQuestion.mockResolvedValue({ messages: exchange("h", "Tạo khuyến mãi ở đâu?", answer({ intent: "help.promotion", headline: "Trang Khuyến mãi cho phép đặt mức giảm.", kpis: undefined, table: undefined, followUps: [] })) });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Tìm chức năng/ }));
  fireEvent.click(screen.getByRole("button", { name: /Tạo khuyến mãi ở đâu\?/ }));
  expect(await screen.findByRole("heading", { name: "Trang Khuyến mãi cho phép đặt mức giảm." })).toBeInTheDocument();
  expect(mocks.askQuestion).toHaveBeenCalledWith("c1", { intent: "help.promotion", slots: {}, question: undefined });
});

it("answers free typing at once when it is understood, and says what it understood otherwise", async () => {
  renderPage();
  const box = await screen.findByLabelText("Hoặc gõ câu hỏi của bạn");
  mocks.matchQuestion.mockResolvedValueOnce({ status: "matched", source: "rules", intent: "sales.revenue", slots: { period: "today" }, missing: [] });
  fireEvent.change(box, { target: { value: "hôm nay bán được bao nhiêu tiền" } });
  fireEvent.click(screen.getByRole("button", { name: "Hỏi" }));
  await waitFor(() => expect(mocks.askQuestion).toHaveBeenCalledWith("c1", { intent: "sales.revenue", slots: { period: "today" }, question: "hôm nay bán được bao nhiêu tiền" }));
  expect(await screen.findByRole("heading", { name: /Doanh thu thuần/ })).toBeInTheDocument();

  mocks.matchQuestion.mockResolvedValueOnce({ status: "suggest", candidates: [{ intent: "sales.revenue", title: "Doanh thu", slots: { period: "last_30_days" }, missing: [] }, { intent: "sales.top_products", title: "Bán chạy", slots: {}, missing: [] }] });
  fireEvent.change(box, { target: { value: "tình hình" } });
  fireEvent.click(screen.getByRole("button", { name: "Hỏi" }));
  expect(await screen.findByText("Mình chưa chắc bạn muốn hỏi gì. Có phải một trong những câu này?")).toBeInTheDocument();
  const candidates = within(screen.getByRole("status"));
  fireEvent.click(candidates.getByRole("button", { name: "Doanh thu 30 ngày qua là bao nhiêu?" }));
  expect(screen.getByLabelText("Kỳ")).toHaveValue("last_30_days");
  expect(mocks.askQuestion).toHaveBeenCalledTimes(1);
});

it("tells the owner when nothing matches, pointing to the ready-made questions and the optional AI step", async () => {
  mocks.matchQuestion.mockResolvedValue({ status: "none", aiAvailable: false });
  renderPage();
  fireEvent.change(await screen.findByLabelText("Hoặc gõ câu hỏi của bạn"), { target: { value: "thời tiết" } });
  fireEvent.click(screen.getByRole("button", { name: "Hỏi" }));
  expect(await screen.findByText(/Mình chưa hiểu câu hỏi này/)).toBeInTheDocument();
  expect(screen.getByText(/Chủ cửa hàng có thể bật tùy chọn hiểu câu hỏi bằng OpenAI/)).toBeInTheDocument();
  expect(mocks.askQuestion).not.toHaveBeenCalled();
});

it("opens the product search when the question names no product", async () => {
  mocks.matchQuestion.mockResolvedValue({ status: "matched", source: "rules", intent: "inventory.item", slots: {}, missing: ["item"] });
  renderPage();
  fireEvent.change(await screen.findByLabelText("Hoặc gõ câu hỏi của bạn"), { target: { value: "còn bao nhiêu hàng" } });
  fireEvent.click(screen.getByRole("button", { name: "Hỏi" }));
  expect(await screen.findByText(/Hãy chọn mã hàng để xem câu trả lời/)).toBeInTheDocument();
  expect(screen.getByLabelText("Tìm sản phẩm hoặc SKU")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Xem câu trả lời" })).toBeDisabled();
});

it("shows a server error and keeps the question form open", async () => {
  mocks.askQuestion.mockRejectedValue(new Error("Bạn không có quyền xem thông tin của câu hỏi này."));
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Doanh thu 7 ngày qua là bao nhiêu\?/ }));
  fireEvent.click(screen.getByRole("button", { name: "Xem câu trả lời" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Bạn không có quyền xem thông tin của câu hỏi này.");
  expect(screen.getByRole("button", { name: "Xem câu trả lời" })).toBeEnabled();
});

it("keeps older conversations readable and offers follow-ups only on the newest answer", async () => {
  const oldEvidence = { metric: "netRevenue", subject: null, current: "100.00", previous: "80.00", difference: "20.00", percent: "25.00", ranges: { current: { from: "2026-11-01", to: "2026-11-07" }, previous: { from: "2026-10-25", to: "2026-10-31" } }, warnings: { excludedSaleItems: 0, excludedReturnItems: 0, missingReturnCostLinks: 0 }, asOf: "2026-11-08T05:00:00Z" } as unknown as AssistantMessage["evidence"];
  mocks.listConversations.mockResolvedValue({ items: [{ id: "c9", createdAt: "2026-11-08T00:00:00Z", updatedAt: "2026-11-08T00:00:00Z" }], page: 1, hasMore: false });
  mocks.getConversation.mockResolvedValue({ id: "c9", createdAt: "x", updatedAt: "y", messages: [...exchange("old", "Mã nào bán chạy?", oldEvidence, "Cũ"), ...exchange("new", "Doanh thu 7 ngày qua là bao nhiêu?", answer())] });
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /^\d/ }));
  expect(await screen.findByText("Câu trả lời của phiên bản trước, chỉ để xem lại.")).toBeInTheDocument();
  const articles = screen.getAllByRole("article");
  expect(articles[0]).toHaveAccessibleName("Câu hỏi: Doanh thu 7 ngày qua là bao nhiêu?");
  expect(within(articles[0]).getByRole("button", { name: "Xem hôm nay" })).toBeInTheDocument();
  expect(within(articles[1]).queryByRole("button", { name: "Xem hôm nay" })).not.toBeInTheDocument();
});

it("says so when the person may not ask anything", async () => {
  mocks.getCatalog.mockResolvedValue({ groups: [], intents: [] });
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Bạn chưa có quyền xem dữ liệu nào mà trợ lý có thể trả lời.");
});
