import type { FactorRow } from "../replenishment/forecast-factors";

/**
 * Where a tracked adjustment stands, as Tab 3's blocks C and D name it. Read from the decision kept with the row (the shop's
 * measurement, or for the level the forecast's own correction), never from whether this forecast applies it. The replenishment
 * page keeps its own words (`stateLabel` of forecast-factors).
 */
export type TrackedStatus = "READY" | "NO_CHANGE" | "NOT_USED" | "DATA" | "CHECK" | "UNKNOWN";

export const TRACKED_ORDER: TrackedStatus[] = ["READY", "NO_CHANGE", "NOT_USED", "DATA", "CHECK", "UNKNOWN"];

export const STATUS_LABELS: Record<TrackedStatus, string> = {
  READY: "Đủ điều kiện sử dụng", NO_CHANGE: "Không cần chỉnh", NOT_USED: "Chưa sử dụng", DATA: "Chờ dữ liệu", CHECK: "Chờ kiểm chứng", UNKNOWN: "Chưa xác định",
};

/** The same states on the filter chips, short. */
export const FILTER_LABELS: Record<TrackedStatus, string> = { ...STATUS_LABELS, READY: "Đủ điều kiện" };

/** A shop factor or range calibration still waiting: for data or for its check, as stored; an older one without a reason only when its counts say so. */
function waiting(row: FactorRow): TrackedStatus {
  if (row.waitingFor === "CHECK") return "CHECK";
  if (row.waitingFor === "DATA") return "DATA";
  const factor = row.factor;
  if (factor) {
    const short = (["days", "occasions", "weeks"] as const).some((name) => Number.isFinite(factor.evidence?.[name]) && Number.isFinite(factor.required?.[name]) && factor.evidence[name] < factor.required[name]);
    return short ? "DATA" : "UNKNOWN";
  }
  const calibration = row.calibration;
  if (calibration && Number.isFinite(calibration.weeks) && Number.isFinite(calibration.requiredWeeks) && calibration.weeks < calibration.requiredWeeks!) return "DATA";
  return "UNKNOWN";
}

export function trackedStatus(row: FactorRow): TrackedStatus {
  if (row.key === "LEVEL") {
    switch (row.correction?.reason) {
      case "APPLIED": return "READY";
      case "SMALL_DEVIATION": case "WITHIN_NOISE": return "NO_CHANGE";
      case "INCONSISTENT": return "NOT_USED";
      case "NOT_ENOUGH_WINDOWS": return "DATA";
      default: return "UNKNOWN";
    }
  }
  // A placeholder row: nothing measured for it yet, so no decision to name.
  const status = row.factor?.status ?? row.calibration?.status;
  switch (status) {
    case "READY": return "READY";
    case "NO_CHANGE": return "NO_CHANGE";
    case "NOT_HELPFUL": return "NOT_USED";
    case "WAITING": return waiting(row);
    default: return "UNKNOWN";
  }
}

/** The status cell: the level whose weeks did not lean one way was not applied, not tried and found wanting. */
export function trackedStatusLabel(row: FactorRow): string {
  if (row.key === "LEVEL" && row.correction?.reason === "INCONSISTENT") return "Chưa áp dụng";
  return STATUS_LABELS[trackedStatus(row)];
}
