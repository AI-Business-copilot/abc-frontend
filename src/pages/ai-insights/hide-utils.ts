import { MAX_HIDE_DAYS } from "@/api/ai-insights";

/** Quick choices offered next to the free number box. */
export const HIDE_PRESETS = [3, 7, 14, MAX_HIDE_DAYS] as const;

const DAY_MS = 86_400_000;

/** Today in the shop's time zone (YYYY-MM-DD), because that is how the server dates a hide. */
export function shopToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);

/** A number of days typed by the owner: a whole number from 1 to 28, or null. */
export function parseHideDays(text: string): number | null {
  const value = text.trim();
  if (!/^\d+$/.test(value)) return null;
  const days = Number(value);
  return days >= 1 && days <= MAX_HIDE_DAYS ? days : null;
}

/** An alert is hidden while today is before the day it shows again. */
export const isHidden = (hiddenUntil: string | null | undefined, today: string) => Boolean(hiddenUntil) && today < hiddenUntil!;

/** "Hiện lại ngày 10/12 (còn 7 ngày)" for a hidden alert. */
export function hiddenNote(hiddenUntil: string, today: string): string {
  const left = Math.max(0, daysBetween(today, hiddenUntil));
  const [, month, day] = hiddenUntil.split("-");
  return `Hiện lại ngày ${day}/${month} (còn ${left} ngày)`;
}

/**
 * The day the product is expected to run out, from what the alert knows: the stock-out date when it has one,
 * otherwise today plus the days of cover.
 */
export function expectedStockoutDate(metrics: Record<string, unknown> | undefined, today: string, stockoutDate?: string | null): string | null {
  if (stockoutDate) return stockoutDate;
  if (typeof metrics?.stockoutDate === "string") return metrics.stockoutDate;
  const cover = metrics?.daysOfCover;
  if (typeof cover === "number" && Number.isFinite(cover)) {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + Math.ceil(cover) * DAY_MS);
    return date.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * The warning shown on a hidden alert when the product is expected to run out before the alert shows again.
 * The alert is not un-hidden; the owner is only told what hiding costs.
 */
export function hideReminder(hiddenUntil: string | null | undefined, stockoutDate: string | null, today: string): string | null {
  if (!isHidden(hiddenUntil, today) || !stockoutDate || stockoutDate >= hiddenUntil!) return null;
  const format = (date: string) => date.split("-").reverse().slice(0, 2).join("/");
  return stockoutDate <= today
    ? `Đang hết hàng hoặc sẽ hết ngay hôm nay, trước ngày cảnh báo hiện lại (${format(hiddenUntil!)}).`
    : `Dự kiến hết hàng ngày ${format(stockoutDate)}, trước ngày cảnh báo hiện lại (${format(hiddenUntil!)}).`;
}

const STORAGE_KEY = "ai-alerts:show-hidden";

/** Whether the owner wants to see hidden alerts (dimmed, at the end). Shown unless switched off. */
export function readShowHidden(storage: Pick<Storage, "getItem"> = window.localStorage): boolean {
  try { return storage.getItem(STORAGE_KEY) !== "false"; } catch { return true; }
}

export function writeShowHidden(value: boolean, storage: Pick<Storage, "setItem"> = window.localStorage) {
  try { storage.setItem(STORAGE_KEY, String(value)); } catch { /* a blocked storage only loses the preference */ }
}
