const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  ...DATE_OPTIONS,
  hour: "2-digit",
  minute: "2-digit",
};

/** Formats numeric amounts as Vietnamese currency with the `₫` symbol. */
export function formatVnd(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "0 ₫";
  const amount = Math.round(Number(value) || 0);
  return `${new Intl.NumberFormat("vi-VN").format(amount)} ₫`;
}

/** Formats large Vietnamese currency amounts in compact form (e.g. `1,5 tr`, `2,10 tỷ`). */
export function formatCompactVnd(value: number, includeMillions = true): string {
  if (!value) return "0 ₫";
  if (Math.abs(value) >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2).replace(".", ",")} tỷ`;
  }
  if (includeMillions && Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(".", ",")} tr`;
  }
  return formatVnd(value);
}

/** Formats ISO date/timestamp values as `dd/MM/yyyy` in `Asia/Ho_Chi_Minh`. */
export function formatDateVi(value: string | Date | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat("vi-VN", DATE_OPTIONS).format(parsed);
}

/** Formats ISO timestamps as `HH:mm dd/MM/yyyy` (locale `vi-VN`) in `Asia/Ho_Chi_Minh`. */
export function formatDateTimeVi(value: string | Date | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat("vi-VN", DATE_TIME_OPTIONS).format(parsed);
}
