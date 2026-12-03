import { expect, it } from "vitest";

import type { LotAttentionItem } from "@/types/scrap";
import { expiryText, handlingLabel, lotLink, nextStep, summaryText } from "@/pages/ai-insights/today/expired-lots-text";

const item = (overrides: Partial<LotAttentionItem> = {}): LotAttentionItem => ({
  lotItemId: "li-1", lotId: "lot-1", lotNumber: "L-001", productId: "p1", productName: "Sữa", variantId: "v1", sku: "MILK-1",
  expirationDate: "2026-11-20", daysUntilExpiry: -5, kind: "EXPIRED", quantity: 12, shelfCell: null, handling: "NONE", scrapOrder: null,
  ...overrides,
});

it("words the distance from expiry for expired, today and unsellable lots", () => {
  expect(expiryText(item())).toBe("Quá hạn 5 ngày");
  expect(expiryText(item({ daysUntilExpiry: 0 }))).toBe("Hết hạn hôm nay");
  expect(expiryText(item({ kind: "UNSELLABLE", daysUntilExpiry: 3 }))).toBe("Còn 3 ngày đến hạn, không còn được bán");
});

it("tells staff the next step by whether a scrap order exists", () => {
  expect(nextStep(item())).toBe("Ngừng bán, kiểm tra và lập phiếu hủy");
  expect(nextStep(item({ kind: "UNSELLABLE" }))).toBe("Ngừng bán, kiểm tra và xử lý lô hàng");
  expect(nextStep(item({ handling: "PENDING" }))).toMatch(/chờ chủ cửa hàng duyệt/);
  expect(nextStep(item({ handling: "REDO" }))).toMatch(/lập phiếu hủy mới/);
  expect(handlingLabel(item({ handling: "REDO" }))).toBe("Phiếu hủy trước không được duyệt");
});

it("summarises the list and links to the lot", () => {
  const empty = { expired: 0, unsellable: 0, awaitingApproval: 0, needsAction: 0 };
  expect(summaryText(empty)).toBe("Không có lô hàng nào đã hết hạn còn tồn trong kho.");
  expect(summaryText({ ...empty, expired: 2, needsAction: 2 })).toBe("Có 2 lô đã hết hạn còn tồn trong kho.");
  expect(lotLink(item({ lotItemId: "a b" }))).toBe("/inventory/lots?focus=a%20b");
});
