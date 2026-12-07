import type { Cell, ColumnKind } from "@/api/assistant";

const NUMBER = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const WHOLE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const dong = (value: number) => `${WHOLE.format(Math.round(value))} ₫`;

/** How one table cell reads; missing values show a dash rather than a made-up zero. */
export function formatCell(value: Cell, kind: ColumnKind = "text"): string {
  if (value === null || value === undefined || value === "") return "—";
  if (kind === "money") return typeof value === "number" ? dong(value) : String(value);
  if (kind === "number") return typeof value === "number" ? NUMBER.format(value) : String(value);
  if (kind === "percent") return typeof value === "number" ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value)}%` : String(value);
  if (kind === "date" && typeof value === "string" && ISO_DAY.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
  return String(value);
}

/** "+8%", "+1,2 triệu ₫", "Mới" read as up; "-4%", "−350.000 ₫" (either minus sign), "Giảm" as down. */
export const changeTone = (text: string) => (text.startsWith("+") || text === "Mới" || text === "Tăng" ? "up" : text.startsWith("-") || text.startsWith("−") || text === "Giảm" ? "down" : "flat");

export const axisMoney = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const fmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
  if (abs >= 1e9) return `${sign}${fmt.format(abs / 1e9)} tỷ`;
  if (abs >= 1e6) return `${sign}${fmt.format(abs / 1e6)} tr`;
  if (abs >= 1e3) return `${sign}${fmt.format(abs / 1e3)} k`;
  return String(value);
};

export const timeOf = (iso: string) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }).format(new Date(iso));
