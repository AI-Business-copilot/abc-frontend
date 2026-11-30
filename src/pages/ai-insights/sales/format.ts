import { posMoney } from "../pos-format";

/** POS amounts arrive as strings with exactly two decimals; this keeps them exact instead of going through floats. */
export function centsOf(value: string): bigint {
  if (!/^-?\d+\.\d{2}$/.test(value)) throw new Error("Giá trị tiền không hợp lệ trong phân tích POS.");
  return BigInt(value.replace(".", ""));
}

export function fromCents(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(3, "0");
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

const decimal = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** Short amount for sentences and cards: "12,4 triệu ₫"; below one million the exact amount is shown. */
export function compactMoney(value: string): string {
  const cents = centsOf(value);
  const sign = cents < 0n ? "-" : "";
  const dong = (cents < 0n ? -cents : cents) / 100n;
  if (dong >= 1_000_000_000n) return `${sign}${decimal(Number(dong) / 1e9)} tỷ ₫`;
  if (dong >= 1_000_000n) return `${sign}${decimal(Number(dong) / 1e6)} triệu ₫`;
  return posMoney(value);
}

export const moneyNumber = (value: string) => Number(value);

/** Compact axis label for a chart value in dong. */
export function axisMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${decimal(abs / 1e9)} tỷ`;
  if (abs >= 1e6) return `${sign}${decimal(abs / 1e6)} tr`;
  if (abs >= 1e3) return `${sign}${decimal(abs / 1e3)} k`;
  return `${value}`;
}

export type Change = { difference: string; percent: string | null };
export type Direction = "up" | "down" | "flat";

export function direction(change: Change): Direction {
  const cents = centsOf(change.difference);
  return cents > 0n ? "up" : cents < 0n ? "down" : "flat";
}

const percentValue = (percent: string) => `${Number(percent.replace(/^-/, "")).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;

/** "tăng 8,5%" / "giảm 4%" / "không đổi"; says so when the previous period was zero or negative and no ratio exists. */
export function changePhrase(change: Change): string {
  const dir = direction(change);
  if (dir === "flat") return "không đổi";
  const verb = dir === "up" ? "tăng" : "giảm";
  return change.percent === null ? `${verb} (kỳ trước bằng 0 hoặc âm nên không tính tỷ lệ)` : `${verb} ${percentValue(change.percent)}`;
}

/** Short chip text: "+8,5%", "-4%", "mới" when there is no ratio, "=" when unchanged. */
export function changeChip(change: Change): string {
  const dir = direction(change);
  if (dir === "flat") return "Không đổi";
  if (change.percent === null) return dir === "up" ? "Tăng" : "Giảm";
  return `${dir === "up" ? "+" : "-"}${percentValue(change.percent)}`;
}

/** Difference of two exact amounts with the same ratio rule the server uses (no ratio when the base is zero or negative). */
export function changeOf(current: string, previous: string): Change {
  const a = centsOf(current);
  const b = centsOf(previous);
  const difference = a - b;
  if (b <= 0n) return { difference: fromCents(difference), percent: null };
  // Rounded half away from zero to two decimals, like the server's toFixed(2).
  const numerator = (difference < 0n ? -difference : difference) * 10000n;
  const abs = (numerator * 2n + b) / (2n * b);
  const sign = difference < 0n ? "-" : "";
  return { difference: fromCents(difference), percent: `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}` };
}

export function unitsChange(current: number, previous: number): Change {
  return changeOf(`${current}.00`, `${previous}.00`);
}
