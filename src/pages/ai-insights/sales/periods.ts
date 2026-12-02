import { dayOffset } from "../pos-format";

export type PresetId = "last7" | "last14" | "last30" | "lastWeek" | "thisMonth" | "lastMonth" | "custom";
export type Range = { from: string; to: string };

export const MAX_DAYS = 183;
export const PRESETS: Array<{ id: PresetId; label: string }> = [
  { id: "last7", label: "7 ngày qua" },
  { id: "last14", label: "14 ngày qua" },
  { id: "last30", label: "30 ngày qua" },
  { id: "lastWeek", label: "Tuần trước" },
  { id: "thisMonth", label: "Tháng này" },
  { id: "lastMonth", label: "Tháng trước" },
  { id: "custom", label: "Tùy chọn" },
];

export function dayCount(range: Range) {
  return Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The period right before, with the same number of days. */
export function previousRange(range: Range): Range & { dayCount: number } {
  const count = dayCount(range);
  const to = dayOffset(range.from, -1);
  return { from: dayOffset(to, -(count - 1)), to, dayCount: count };
}

const lastOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
const firstOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);

/** Presets end on the last complete day; today is only included through the custom range. */
export function presetRange(id: Exclude<PresetId, "custom">, today: string): Range {
  const yesterday = dayOffset(today, -1);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  switch (id) {
    case "last7": return { from: dayOffset(yesterday, -6), to: yesterday };
    case "last14": return { from: dayOffset(yesterday, -13), to: yesterday };
    case "last30": return { from: dayOffset(yesterday, -29), to: yesterday };
    case "lastWeek": {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      const end = dayOffset(today, -((weekday + 6) % 7) - 1);
      return { from: dayOffset(end, -6), to: end };
    }
    case "thisMonth": {
      const from = firstOfMonth(year, month);
      return { from, to: yesterday < from ? today : yesterday };
    }
    case "lastMonth": return { from: firstOfMonth(year, month - 1), to: lastOfMonth(year, month - 1) };
  }
}

export function detectPreset(range: Range, today: string): PresetId {
  const match = PRESETS.find((preset) => preset.id !== "custom" && (() => {
    const candidate = presetRange(preset.id as Exclude<PresetId, "custom">, today);
    return candidate.from === range.from && candidate.to === range.to;
  })());
  return match?.id ?? "custom";
}

export function validateRange(range: Range, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(range.from) || !/^\d{4}-\d{2}-\d{2}$/.test(range.to)) return "Hãy chọn đủ ngày bắt đầu và ngày kết thúc.";
  if (range.to < range.from) return "Ngày kết thúc không được sớm hơn ngày bắt đầu.";
  if (range.to > today) return "Kỳ phân tích không được kết thúc trong tương lai.";
  if (dayCount(range) > MAX_DAYS) return `Kỳ phân tích tối đa ${MAX_DAYS} ngày.`;
  return "";
}

export function parseRange(search: URLSearchParams, today: string): Range {
  const from = search.get("from");
  const to = search.get("to");
  const candidate = from && to ? { from, to } : null;
  return candidate && !validateRange(candidate, today) ? candidate : presetRange("last7", today);
}
