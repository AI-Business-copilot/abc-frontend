import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ForecastGuidePage } from "@/pages/ai-insights/guide/forecast-guide-page";
import { GUIDE_ARTICLES } from "@/pages/ai-insights/guide/guide-content";
import { flatten, GUIDE_TREE, resolveId, searchGuide, visibleTree } from "@/pages/ai-insights/guide/guide-tree";

vi.mock("@/components/layout/app-layout", () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));

const open = (hash = "") => render(<MemoryRouter initialEntries={[`/app/forecast-guide${hash}`]}><ForecastGuidePage /></MemoryRouter>);
const toc = () => within(screen.getByRole("navigation", { name: "Mục lục" }));
const tree = visibleTree(GUIDE_TREE, (id) => id in GUIDE_ARTICLES);

describe("the guide's tree", () => {
  it("has every article written, and older ids open the article that replaced them", () => {
    expect(flatten(tree).map((node) => node.id)).toEqual(flatten(GUIDE_TREE).map((node) => node.id));
    expect(resolveId(tree, "#mo-hinh")).toBe("mo-hinh-ai");
    expect(resolveId(tree, "#trang-thai-dieu-chinh")).toBe("trang-thai-dieu-chinh");
    expect(resolveId(tree, "#goi-y-nhap-hang")).toBe("so-luong-de-xuat-nhap");
    // The links of the stock alert open the articles on the quantity and the reserve.
    expect(resolveId(tree, "#so-luong-de-xuat-nhap")).toBe("so-luong-de-xuat-nhap");
    expect(resolveId(tree, "#ton-kho-du-phong")).toBe("ton-kho-du-phong");
    expect(searchGuide(tree, "muc phuc vu").map((node) => node.id)).toContain("ton-kho-du-phong");
    expect(resolveId(tree, "#khong-co")).toBeNull();
    expect(resolveId(tree, "")).toBeNull();
    // Every article a link names is in the tree.
    for (const article of Object.values(GUIDE_ARTICLES)) for (const id of article.related ?? []) expect(resolveId(tree, id)).not.toBeNull();
  });

  it("finds articles by title or keyword, accents ignored", () => {
    expect(searchGuide(tree, "tet").map((node) => node.id)).toContain("dip-le");
    expect(searchGuide(tree, "sai so").map((node) => node.id)).toContain("cach-do-sai-so");
    expect(searchGuide(tree, "  ")).toEqual([]);
  });
});

describe("the guide page", () => {
  it("opens on the parts only, folded, with the parts as cards", () => {
    open();
    expect(screen.getByRole("heading", { level: 2, name: "Cách hệ thống dự báo" })).toBeInTheDocument();
    expect(toc().getAllByRole("link").map((link) => link.textContent)).toEqual(["Tổng quan", "Dự báo", "Điều chỉnh", "Kiểm chứng", "Ứng dụng", "Thuật ngữ"]);
    expect(within(screen.getByRole("region", { name: "Các phần của tài liệu" })).getAllByRole("link")).toHaveLength(6);
  });

  it("opens the linked article alone, its parents open and its entry marked, with the way back and on", () => {
    open("#thu-trong-tuan");
    expect(screen.getByRole("heading", { level: 2, name: "Thứ trong tuần" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Khuyến mãi" })).not.toBeInTheDocument();
    expect(toc().getByRole("link", { name: "Thứ trong tuần" })).toHaveAttribute("aria-current", "page");
    expect(toc().getByRole("button", { name: "Thu gọn Điều chỉnh" })).toHaveAttribute("aria-expanded", "true");
    expect(toc().getByRole("button", { name: "Thu gọn Yếu tố của cửa hàng" })).toHaveAttribute("aria-expanded", "true");
    expect(toc().queryByRole("link", { name: "Mô hình AI" })).not.toBeInTheDocument(); // another part stays folded
    expect(within(screen.getByRole("navigation", { name: "Vị trí trong tài liệu" })).getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Cách hệ thống dự báo", "Điều chỉnh", "Yếu tố của cửa hàng"]);
    expect(screen.getByRole("article")).toHaveTextContent(/^Thứ trong tuầnĐiều cần biếtCửa hàng có thể bán nhiều hơn/);
    expect(screen.getByRole("article").querySelector("details.fg-formula-block")).not.toHaveAttribute("open");
    const pager = within(screen.getByRole("navigation", { name: "Bài trước và bài tiếp theo" }));
    expect(pager.getByRole("link", { name: /Bài trước/ })).toHaveTextContent("Yếu tố của cửa hàng");
    expect(pager.getByRole("link", { name: /Bài tiếp theo/ })).toHaveTextContent("Chu kỳ tháng");
    expect(within(screen.getByRole("region", { name: "Bài viết liên quan" })).getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Tự điều chỉnh mức bán", "Chu kỳ tháng", "Kiểm tra trước khi áp dụng", "Trạng thái của các điều chỉnh"]);
  });

  it("goes to another article from the contents, folds a branch by its arrow and finds articles by search", () => {
    open("#thu-trong-tuan");
    fireEvent.click(toc().getByRole("link", { name: "Khuyến mãi" }));
    expect(screen.getByRole("heading", { level: 2, name: "Khuyến mãi" })).toBeInTheDocument();
    fireEvent.click(toc().getByRole("button", { name: "Thu gọn Yếu tố của cửa hàng" }));
    expect(toc().queryByRole("link", { name: "Khuyến mãi" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Khuyến mãi" })).toBeInTheDocument(); // folding keeps the article
    fireEvent.change(screen.getByRole("searchbox", { name: "Tìm trong tài liệu" }), { target: { value: "tet" } });
    const results = within(screen.getByRole("region", { name: "Kết quả tìm kiếm" }));
    fireEvent.click(results.getByRole("link", { name: /^Dịp lễ/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Dịp lễ" })).toBeInTheDocument();
    expect(toc().getByRole("link", { name: "Dịp lễ" })).toHaveAttribute("aria-current", "page");
  });

  it("shows a part with its articles as cards, and an old link lands on the article that replaced it", () => {
    open("#dieu-chinh");
    expect(screen.getByRole("list", { name: "Thứ tự áp dụng các điều chỉnh" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Các bài trong Điều chỉnh" })).getAllByRole("link").map((link) => link.querySelector("strong")?.textContent))
      .toEqual(["Nguyên tắc điều chỉnh dự báo", "Tự điều chỉnh mức bán", "Yếu tố của cửa hàng", "Cách hệ thống học và kiểm tra điều chỉnh", "Điều chỉnh khoảng có thể bán"]);
  });

  it("opens an older id on the article that replaced it", () => {
    open("#mo-hinh");
    expect(screen.getByRole("heading", { level: 2, name: "Mô hình AI" })).toBeInTheDocument();
  });
});
