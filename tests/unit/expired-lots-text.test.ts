import { expect, it } from "vitest";

import type { LotAttentionItem, LotHandling } from "@/types/scrap";
import { expiryText, handlingLabel, kindLabel, lotLink, nextStep, offersQuarantine, returnLink, summaryText } from "@/pages/ai-insights/today/expired-lots-text";
import { quarantineButtonText, returnedLine } from "@/lib/lot-handling-text";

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
  expect(summaryText(empty)).toBe("Không có lô hàng nào đã hết hạn hoặc đến mốc cận date cần xử lý.");
  expect(summaryText({ ...empty, expired: 2, needsAction: 2 })).toBe("Có 2 lô đã hết hạn còn tồn.");
  expect(summaryText({ ...empty, expired: 1, atMark: 3, needsAction: 4 })).toBe("Có 1 lô đã hết hạn còn tồn, 3 lô đến mốc cận date cần trả NCC hoặc cách ly.");
  expect(lotLink(item({ lotItemId: "a b" }))).toBe("/inventory/lots?focus=a%20b");
});

const handling = (over: Partial<LotHandling> = {}, ret: Partial<LotHandling["return"]> = {}): LotHandling => ({
  lotItemId: "li-1", today: "2026-12-06", daysToExpiry: 20, clearanceDays: 30, markDays: 30, markDate: "2026-11-26", markBy: "SKU",
  stage: "AT_MARK", stock: 30, quarantined: 0, quarantine: "NONE", handling: "RETURN", nextAction: "RETURN",
  return: {
    status: "ELIGIBLE", source: "RECEIPT", supplier: { id: "s1", name: "NCC A" }, receipt: { id: "r1", code: "PN-1" }, refundPct: 50,
    minDaysLeft: 14, maxDaysLeft: 30, windowStated: true, opensOn: "2026-11-26", deadline: "2026-12-12", minOrderQty: null, orderedQty: 24,
    cap: null, returnableQty: 30, ...ret,
  },
  ...over,
});

it("offers the return slip for a lot at its mark that can go back, and quarantine otherwise", () => {
  const eligible = item({ kind: "AT_MARK", daysUntilExpiry: 20, lotHandling: handling() });
  expect(kindLabel(eligible)).toBe("Đến mốc cận date");
  expect(expiryText(eligible)).toBe("Còn 20 ngày đến hạn (mốc xử lý 26/11/2026)");
  expect(handlingLabel(eligible)).toBe("Đủ điều kiện trả NCC");
  expect(nextStep(eligible)).toMatch(/Tạo phiếu trả nhà cung cấp trước hết ngày 12\/12\/2026 \(trả được 30 đơn vị\)/);
  expect(returnLink(eligible)).toBe("/purchases/returns?lotItemId=li-1");
  expect(offersQuarantine(eligible)).toBe(true);

  const notYet = item({ kind: "AT_MARK", lotHandling: handling({ nextAction: "QUARANTINE", handling: "RETURN", quarantine: "PARTIAL", quarantined: 10 }, { status: "NOT_YET", opensOn: "2026-12-10" }) });
  expect(returnLink(notYet)).toBeNull();
  expect(nextStep(notYet)).toBe("Cách ly 20 đơn vị còn trên kệ, rồi trả NCC từ ngày 10/12/2026");
  expect(handlingLabel(notYet)).toBe("Đã cách ly 10/30, còn 20 trên kệ");

  // All of it is off the shelf: while it can still go back, staff can still mark units of it as defective.
  const full = item({ kind: "AT_MARK", lotHandling: handling({ nextAction: "WAIT_RETURN", quarantine: "FULL", quarantined: 30 }, { status: "NOT_YET" }) });
  expect(offersQuarantine(full)).toBe(true);
  expect(quarantineButtonText(full.lotHandling)).toBe("Ghi nhận hàng lỗi");
  expect(nextStep(full)).toBe("Đã cách ly, chờ tới khoảng được trả NCC");
  const allDefective = item({ kind: "AT_MARK", lotHandling: handling({ nextAction: "WAIT_EXPIRY", quarantine: "FULL", quarantined: 30, defective: 30 }, { status: "ELIGIBLE", returnableQty: 0 }) });
  expect(offersQuarantine(allDefective)).toBe(false);
  const noReturn = item({ kind: "AT_MARK", lotHandling: handling({ nextAction: "WAIT_EXPIRY", quarantine: "FULL", quarantined: 30 }, { status: "WINDOW_PASSED" }) });
  expect(offersQuarantine(noReturn)).toBe(false);

  // Part of the lot went back already: the rest can go back too, or be quarantined when defective.
  const partly = item({ kind: "AT_MARK", lotHandling: handling({ stock: 12, returned: { quantity: 18, slips: 2, lastAt: "2026-12-05T03:00:00.000Z" } }, { returnableQty: 12 }) });
  expect(nextStep(partly)).toBe("Tạo phiếu trả nhà cung cấp cho phần còn lại trước hết ngày 12/12/2026 (trả được 12 đơn vị); hàng lỗi hoặc chưa trả ngay thì cách ly");
  expect(returnedLine(partly.lotHandling!)).toBe("Đã trả NCC 18 (2 phiếu, gần nhất 05/12/2026) · còn lại 12");
  expect(offersQuarantine(partly)).toBe(true);
  expect(returnLink(item({ lotHandling: handling() }))).toBeNull();
});
