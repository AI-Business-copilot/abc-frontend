import type {
  BehaviourDimension, EventGroup, ForecastAdjustments, ForecastCorrection, ForecastFactorEstimate, ForecastFactors, IntervalStratum, ProductSegment, Reaction,
  StratumCalibration,
} from "@/api/ai-insights";
import type { GuideSection } from "../today/guide-link";
import { levelSentence } from "../today/level-correction";

const GROUP_LABELS: Record<EventGroup, string> = {
  tet: "Tết", gift: "Dịp tặng quà (8/3, 20/10, 20/11…)", shopping_day: "Ngày hội mua sắm (11/11, 12/12, Black Friday…)", school: "Mùa tựu trường",
};

const DIMENSION_NAMES: Record<BehaviourDimension, string> = {
  PROMOTION: "Khuyến mãi", tet: "Tết", gift: "Dịp tặng quà", shopping_day: "Ngày hội mua sắm", school: "Mùa tựu trường",
};

const DIMENSION_PHRASES: Record<BehaviourDimension, string> = {
  PROMOTION: "khi khuyến mãi", tet: "dịp Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường",
};

const REACTION_LABELS: Record<Reaction, string> = {
  STRONG_UP: "bán tăng mạnh", UP: "bán tăng nhẹ", FLAT: "bán gần như không đổi", DOWN: "bán giảm",
};

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTH_PHASES = ["Ngày 1–10", "ngày 11–20", "ngày 21–cuối tháng"];

export type FactorState = "IN_USE" | "NO_CHANGE" | "NOT_HELPFUL" | "WAITING";

export type FactorRow = {
  key: string;
  label: string;
  /** Who the factor is learned from. */
  scope: string;
  state: FactorState;
  /** For WAITING: whether more data or the check of the newest weeks or occasions is awaited. */
  waitingFor?: "DATA" | "CHECK";
  text: string;
  /** What the row was read from, for a detail laid out part by part (Tab 3): the shop's factor, the range calibration, or the level. */
  factor?: ForecastFactorEstimate;
  calibration?: StratumCalibration;
  correction?: ForecastCorrection;
};

const percent = (value: number) => `${Math.round(Math.abs(value - 1) * 100)}%`;
const signed = (value: number) => `${value >= 1 ? "+" : "−"}${percent(value)}`;
const unit = (dimension: BehaviourDimension) => (dimension === "PROMOTION" ? "đợt" : "dịp");

/** The products a segment holds, in words: "Các sản phẩm bán tăng mạnh dịp tặng quà". */
export function segmentLabel(segment: string): string {
  const [dimension, reaction] = segment.split(":") as [BehaviourDimension, Reaction];
  if (!DIMENSION_PHRASES[dimension] || !REACTION_LABELS[reaction]) return segment;
  return `Các sản phẩm ${REACTION_LABELS[reaction]} ${DIMENSION_PHRASES[dimension]}`;
}

/** What the product's own sales history says about each promotion or event group it has lived through. */
export function behaviourLines(behaviour: Partial<Record<BehaviourDimension, ProductSegment>> | undefined): string[] {
  if (!behaviour) return [];
  const lines: string[] = [];
  for (const dimension of ["PROMOTION", "tet", "gift", "shopping_day", "school"] as const) {
    const item = behaviour[dimension];
    if (!item) continue;
    const name = DIMENSION_NAMES[dimension];
    if (item.source === "OWN_HISTORY" && item.reaction && item.lift !== null) {
      lines.push(`${name}: ${REACTION_LABELS[item.reaction]} (${signed(item.lift)} qua ${item.occasions} ${unit(dimension)}).`);
    } else if (item.source === "CATEGORY" && item.reaction) {
      lines.push(`${name}: chưa đủ dữ liệu riêng, theo cả danh mục thì ${REACTION_LABELS[item.reaction]}.`);
    } else if (item.declined === "OWN_DIFFERS" && item.lift !== null) {
      lines.push(`${name}: chưa đủ dữ liệu riêng (${signed(item.lift)} qua ${item.occasions} ${unit(dimension)}), nhưng khác cách bán của danh mục nên không áp theo danh mục.`);
    } else if (item.declined === "CATEGORY_MIXED") {
      lines.push(`${name}: chưa đủ dữ liệu riêng; các sản phẩm cùng danh mục phản ứng khác nhau nên chưa dựa vào danh mục.`);
    } else if (item.occasions > 0 && item.lift !== null) {
      lines.push(`${name}: chưa rõ (${signed(item.lift)} qua ${item.occasions} ${unit(dimension)}, chưa đủ chắc để kết luận).`);
    }
  }
  return lines;
}

/** What a factor's occasions are called: "đợt khuyến mãi", "dịp", "dịp có khuyến mãi". */
const occasionName = (factor: ForecastFactorEstimate) =>
  factor.key === "PROMOTION" ? "đợt khuyến mãi" : factor.key === "PROMO_EVENT" ? "dịp có khuyến mãi" : "dịp";

/** Rules of abc-backend's FACTOR_RULES the words below state. */
const FACTOR_RULE = { minImprovement: 0.05, minDeviation: 0.05, minCheckDays: 40, checkWeeks: 2 } as const;

const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
const pct = (value: number) => `${Math.round(value * 100)}%`;
/** A relative change of an error, to one decimal: "1,5%". */
const relPct = (value: number) => `${(Math.abs(value) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
/**
 * "khoảng 4,7%", or "dưới 5%" when one decimal would round a change still under the threshold it is read against up onto it,
 * so a figure never contradicts the verdict beside it.
 */
const about = (value: number, threshold: number) => (Math.abs(value) < threshold && Math.round(Math.abs(value) * 1000) >= Math.round(threshold * 1000)
  ? `dưới ${Math.round(threshold * 100)}%` : `khoảng ${relPct(value)}`);
const relative = (check: { before: number; after: number }) => (check.before > 0 ? (check.after - check.before) / check.before : 0);
/** Below this a change of the error reads as none at all. */
const SAME_ERROR = 0.0005;

/** One check, said in numbers: "Sai số khi kiểm chứng: 67% → 66%, giảm khoảng 1,5% — chưa đạt yêu cầu 5%." */
function checkLine(label: string, check: { before: number; after: number }): string {
  const change = relative(check);
  const moved = Math.abs(change) < SAME_ERROR ? "gần như không đổi" : `${change < 0 ? "giảm" : "tăng"} ${about(change, FACTOR_RULE.minImprovement)}`;
  const verdict = -change >= FACTOR_RULE.minImprovement ? "đạt yêu cầu tối thiểu 5%" : "chưa đạt yêu cầu 5%";
  return `${label}: ${pct(check.before)} → ${pct(check.after)}, ${moved} — ${verdict}.`;
}

/** The days a factor is checked on, for its check line. */
const checkScope = (factor: ForecastFactorEstimate) =>
  factor.key === "WEEKDAY" ? "2 tuần gần nhất" : factor.key === "MONTH_CYCLE" ? "2 tháng gần nhất" : `các ${occasionName(factor)} gần nhất`;

/** The factor as applied, or as it would be: its multiplier and what it does to those days. */
function valueLine(factor: ForecastFactorEstimate, applied: boolean): string {
  const label = applied ? "Mức điều chỉnh áp dụng" : "Mức điều chỉnh tính được";
  if (factor.key === "WEEKDAY" && factor.values) return `${label} theo thứ: ${factor.values.map((value, index) => `${WEEKDAYS[index]} ${times(value)}`).join(" · ")}.`;
  if (factor.key === "MONTH_CYCLE" && factor.values) return `${label}: ${factor.values.map((value, index) => `${MONTH_PHASES[index]} ${times(value)}`).join(" · ")}.`;
  if (factor.value === null) return "";
  return `${factor.key === "PROMO_EVENT" ? "Hệ số điều chỉnh bổ sung" : label}: ${times(factor.value)} (${signed(factor.value)}).`;
}

/** The data a factor still lacks: each condition, met or not. */
function waitingData(factor: ForecastFactorEstimate): string {
  if (factor.key === "MONTH_CYCLE") return `Đang chờ thêm dữ liệu: ${factor.evidence.occasions}/${factor.required.occasions} tháng đủ ngày bán thường để so sánh.`;
  const condition = (name: string, have: number, need: number, unitName: string) =>
    have >= need ? `${name}: ${have.toLocaleString("vi-VN")} ${unitName} · đã đủ (cần ít nhất ${need}).` : `${name}: ${have.toLocaleString("vi-VN")}/${need} ${unitName} — chưa đủ.`;
  if (factor.key === "WEEKDAY") {
    return [
      "Hệ thống cần thêm dữ liệu bán hàng qua nhiều tuần để nhận biết thói quen mua hàng theo từng thứ.",
      condition("Số tuần", factor.evidence.weeks, factor.required.weeks, "tuần"),
      condition("Số lượt mặt hàng-tuần", factor.evidence.occasions, factor.required.occasions, "lượt"),
    ].join(" ");
  }
  const name = occasionName(factor);
  const occasionsMet = factor.evidence.occasions >= factor.required.occasions;
  const daysMet = factor.evidence.days >= factor.required.days;
  const lead = !occasionsMet && daysMet
    ? `Đã đủ lượng dữ liệu bán hàng, nhưng mới ghi nhận ${factor.evidence.occasions} ${name}. Hệ thống cần ít nhất ${factor.required.occasions} ${name} để học mức điều chỉnh.`
    : occasionsMet && !daysMet
      ? `Đã đủ số ${name} để đánh giá, nhưng lượng dữ liệu bán hàng vẫn chưa đủ để học mức điều chỉnh.`
      : `Hệ thống cần thêm cả số ${name} và dữ liệu bán hàng để xác định mức điều chỉnh.`;
  return [lead, condition(`Số ${name}`, factor.evidence.occasions, factor.required.occasions, factor.key === "PROMOTION" ? "đợt" : "dịp"), condition("Lượt mặt hàng-ngày", factor.evidence.days, factor.required.days, "lượt")].join(" ");
}

/** Enough to learn from, waiting for the newest weeks or occasions to check on. */
function waitingCheck(factor: ForecastFactorEstimate): string {
  if (factor.key === "MONTH_CYCLE") return "Đã đủ dữ liệu để học, đang chờ đủ 2 tháng gần nhất để kiểm chứng mức điều chỉnh.";
  if (factor.key === "WEEKDAY") return `Đã đủ dữ liệu để học, đang chờ đủ ${FACTOR_RULE.checkWeeks} tuần gần nhất để kiểm chứng mức điều chỉnh.`;
  const kept = factor.check ? ` Lượt mặt hàng-ngày dành riêng để kiểm chứng: ${factor.check.days}/${FACTOR_RULE.minCheckDays}.` : "";
  return `Đã đủ dữ liệu để học, nhưng cần thêm dữ liệu từ các ${occasionName(factor)} gần nhất để kiểm chứng.${kept}`;
}

/** Why a factor with enough data and a large enough value is not used: its own check, or the check with the factors in use. */
function notHelpfulText(factor: ForecastFactorEstimate): string {
  const extra = factor.key === "PROMO_EVENT";
  const own = factor.check ? checkLine(`Sai số khi kiểm chứng trên ${checkScope(factor)}`, factor.check) : "";
  if (factor.rejectedBy === "SYSTEM" && factor.systemCheck) {
    const lead = extra
      ? "Điều chỉnh bổ sung đạt yêu cầu khi kiểm tra riêng, nhưng chưa đạt yêu cầu khi kết hợp với các điều chỉnh đang dùng."
      : "Điều chỉnh này đạt yêu cầu khi thử riêng, nhưng khi kết hợp với các điều chỉnh đang dùng, sai số không giảm đủ 5% nên chưa được sử dụng.";
    const ownLine = factor.check ? checkLine("Kiểm chứng riêng", factor.check) : "";
    return [lead, valueLine(factor, false), ownLine, checkLine("Kiểm chứng kết hợp", factor.systemCheck)].filter(Boolean).join(" ");
  }
  const change = factor.check ? relative(factor.check) : 0;
  const lead = !factor.check
    ? "Đã đủ dữ liệu để học, nhưng kết quả kiểm chứng chưa đạt yêu cầu nên hệ thống chưa sử dụng."
    : change > SAME_ERROR
      ? extra ? "Việc điều chỉnh thêm khi khuyến mãi trùng dịp lễ làm sai số tăng khi kiểm chứng nên chưa được sử dụng."
        : "Đã đủ dữ liệu để học, nhưng việc điều chỉnh làm sai số tăng khi kiểm chứng nên hệ thống chưa sử dụng."
      : change > -SAME_ERROR
        ? extra ? "Việc điều chỉnh thêm gần như không làm thay đổi sai số nên hệ thống chưa sử dụng."
          : "Đã đủ dữ liệu để học, nhưng việc điều chỉnh gần như không làm thay đổi sai số khi kiểm chứng nên hệ thống chưa sử dụng."
        : extra ? "Việc điều chỉnh thêm có giúp giảm sai số, nhưng chưa đạt mức giảm yêu cầu 5% nên chưa được sử dụng."
          : "Việc điều chỉnh có giúp giảm sai số khi kiểm chứng, nhưng mức giảm chưa đạt yêu cầu 5% nên hệ thống chưa sử dụng.";
  return [lead, valueLine(factor, false), own].filter(Boolean).join(" ");
}

export function factorState(factor: ForecastFactorEstimate): FactorState {
  return factor.status === "READY" ? "IN_USE" : factor.status;
}

/** A factor's state in words: why it is or is not used (the first sentence), then the figures that decision rests on. */
export function factorText(factor: ForecastFactorEstimate): string {
  const extra = factor.key === "PROMO_EVENT";
  switch (factor.status) {
    case "READY": return [
      extra
        ? "Khi khuyến mãi trùng dịp lễ, việc điều chỉnh thêm giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ thống sẽ áp dụng điều chỉnh này vào những ngày có cả hai yếu tố."
        : "Đã đủ dữ liệu và việc điều chỉnh giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ số sẽ được áp dụng vào những ngày phù hợp.",
      valueLine(factor, true),
      factor.check ? checkLine(`Sai số khi kiểm chứng trên ${checkScope(factor)}`, factor.check) : "",
    ].filter(Boolean).join(" ");
    case "NO_CHANGE": return extra
      ? "Sau khi đã tính đến ảnh hưởng riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên hệ thống không điều chỉnh thêm."
      : "Đã đủ dữ liệu để đánh giá, nhưng mức cần điều chỉnh dưới 5% nên dự báo được giữ nguyên đối với yếu tố này.";
    case "NOT_HELPFUL": return notHelpfulText(factor);
    default: return factor.waitingFor === "CHECK" ? waitingCheck(factor) : waitingData(factor);
  }
}

function levelRow(correction: ForecastCorrection | undefined): FactorRow {
  const base = { key: "LEVEL", label: "Tự điều chỉnh mức bán", scope: "Riêng sản phẩm này", ...(correction ? { correction } : {}) };
  if (!correction) return { ...base, state: "WAITING", text: "Chưa có đối chiếu cho sản phẩm này." };
  const text = levelSentence(correction) ?? "";
  switch (correction.reason) {
    case "APPLIED": return { ...base, state: "IN_USE", text: `${text} Hệ số mức bán áp dụng: ${times(correction.scale)}, theo ${correction.windows} tuần đối chiếu.` };
    case "SMALL_DEVIATION": case "WITHIN_NOISE": return { ...base, state: "NO_CHANGE", text };
    case "INCONSISTENT": return { ...base, state: "NOT_HELPFUL", text };
    default: return { ...base, state: "WAITING", text: `${text} Số tuần đối chiếu${correction.modelSince ? " từ mô hình mới" : ""}: ${correction.windows}/2.` };
  }
}

const share = (value: number) => `${Math.round(value * 100)}%`;
const side = (scale: number) => (Math.abs(scale - 1) < 0.005 ? "giữ nguyên" : `${scale > 1 ? "nới rộng" : "thu hẹp"} ${percent(scale)}`);

/** Rules of abc-backend's INTERVAL_RULES the words below state. */
const INTERVAL_RULE = { minImprovement: 0.01, minWeeks: 60, checkShare: 0.25, minCheckWeeks: 30 } as const;
const loss = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });

/**
 * How the shop's expected range for one kind of week is calibrated, in words. The decision rests on the quantile (pinball)
 * loss of the range on the newest weeks; the share of weeks inside the range is only for reference.
 */
export function intervalText(calibration: StratumCalibration): string {
  const check = calibration.check;
  const change = check && check.before > 0 ? (check.after - check.before) / check.before : 0;
  const lossLine = check
    ? `Sai số của khoảng dự báo trên ${check.weeks} tuần kiểm chứng: ${loss(check.before)} → ${loss(check.after)}, ${change < 0 ? "giảm" : "tăng"} ${about(change, INTERVAL_RULE.minImprovement)} (yêu cầu giảm ít nhất 1%).`
    : "";
  const coverage = check
    ? `Tỷ lệ số bán nằm trong khoảng (tham khảo, mục tiêu khoảng 80%): ${share(check.coverageBefore)} → ${share(check.coverageAfter)}.`
    : calibration.coverage80 === null ? "" : `Trước đây ${share(calibration.coverage80)} số tuần có số bán nằm trong khoảng dự báo (mục tiêu khoảng 80%).`;
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  switch (calibration.status) {
    case "READY": {
      const scales = calibration.scales!;
      return join("Khi kiểm chứng trên các tuần gần nhất, việc điều chỉnh giúp giảm sai số của khoảng dự báo đạt mức yêu cầu nên hệ thống sử dụng.",
        `Cận trên ${side(scales.p90)}, cận dưới ${side(scales.p10)}.`, lossLine, coverage);
    }
    case "NO_CHANGE": return join("Đã đủ dữ liệu để đánh giá, nhưng mức cần điều chỉnh khoảng dự báo dưới 5% nên giữ nguyên khoảng dự báo.", coverage);
    case "NOT_HELPFUL": return join(change > 0
      ? "Việc điều chỉnh làm sai số của khoảng dự báo tăng khi kiểm chứng nên hệ thống giữ nguyên khoảng dự báo."
      : "Việc điều chỉnh chưa giúp giảm sai số của khoảng dự báo đủ 1% theo yêu cầu nên hệ thống giữ nguyên khoảng dự báo.", lossLine, coverage);
    default: return calibration.waitingFor === "CHECK"
      ? `Đã đủ dữ liệu để học cách điều chỉnh khoảng dự báo, nhưng cần thêm dữ liệu để kiểm chứng kết quả. Dữ liệu kiểm chứng: ${Math.round(INTERVAL_RULE.checkShare * 100)}% số tuần mới nhất được giữ riêng, tối thiểu ${INTERVAL_RULE.minCheckWeeks} tuần.`
      : `Chưa đủ số tuần bán hàng trọn vẹn để học cách điều chỉnh khoảng dự báo. Số tuần trọn vẹn: ${calibration.weeks}/${calibration.requiredWeeks ?? INTERVAL_RULE.minWeeks}.`;
  }
}

const INTERVAL_LABELS: Record<IntervalStratum, string> = {
  ORDINARY: "Khoảng dự báo — tuần thường", SPECIAL: "Khoảng dự báo — tuần có khuyến mãi hoặc dịp lễ",
};

/** The factor of the product's segment when that segment has its own evidence, otherwise the shop's. */
function pick(factors: readonly ForecastFactorEstimate[], segment: string | null, matches: (factor: ForecastFactorEstimate) => boolean) {
  const own = segment ? factors.find((factor) => matches(factor) && factor.scope === "SEGMENT" && factor.segment === segment) : undefined;
  const shop = factors.find((factor) => matches(factor) && factor.scope === "SHOP");
  return own && own.status !== "WAITING" ? own : shop ?? own;
}

/**
 * What can move one product's forecast besides the model itself: its own level, then the shop's weekday pattern, promotions
 * and events, each measured on the products whose sales reacted like this one's.
 */
export function factorRows(factors: ForecastFactors | null | undefined, correction: ForecastCorrection | undefined, variantId: string | undefined): FactorRow[] {
  const rows = [levelRow(correction)];
  const list = factors?.factors ?? [];
  const behaviour = variantId ? factors?.behaviour?.[variantId] : undefined;
  const add = (key: string, label: string, factor: ForecastFactorEstimate | undefined) => {
    if (!factor) { rows.push({ key, label, scope: "Cả cửa hàng", state: "WAITING", text: "Cửa hàng chưa có ngày nào để đo yếu tố này." }); return; }
    rows.push({
      key, label, scope: factor.scope === "SEGMENT" && factor.segment ? segmentLabel(factor.segment) : "Cả cửa hàng",
      state: factorState(factor), text: factorText(factor), factor,
      ...(factor.status === "WAITING" && factor.waitingFor ? { waitingFor: factor.waitingFor } : {}),
    });
  };
  add("WEEKDAY", "Thói quen mua theo thứ", list.find((factor) => factor.key === "WEEKDAY"));
  // Older analyses have no month cycle yet; the row appears once the shop's factors are measured again.
  const month = list.find((factor) => factor.key === "MONTH_CYCLE");
  if (month) add("MONTH_CYCLE", "Chu kỳ trong tháng", month);
  add("PROMOTION", "Khuyến mãi", pick(list, behaviour?.PROMOTION?.segment ?? null, (factor) => factor.key === "PROMOTION"));
  for (const group of ["tet", "gift", "shopping_day", "school"] as const) {
    for (const phase of ["BUILDUP", "AFTER"] as const) {
      const factor = pick(list, behaviour?.[group]?.segment ?? null, (item) => item.key === "EVENT" && item.group === group && item.phase === phase);
      if (!factor) continue;
      add(`EVENT-${group}-${phase}`, `${GROUP_LABELS[group]} — ${phase === "BUILDUP" ? "trước và trong dịp" : "sau dịp"}`, factor);
    }
  }
  // Promotion days inside an event phase, a context of their own measured for the whole shop; shown once the shop has had one.
  for (const group of ["tet", "gift", "shopping_day", "school"] as const) {
    for (const phase of ["BUILDUP", "AFTER"] as const) {
      const factor = list.find((item) => item.key === "PROMO_EVENT" && item.group === group && item.phase === phase);
      if (!factor) continue;
      add(`PROMO_EVENT-${group}-${phase}`, `Khuyến mãi trùng ${EVENT_NAMES[group]} — ${phase === "BUILDUP" ? "trước và trong dịp" : "sau dịp"}`, factor);
    }
  }
  for (const stratum of ["ORDINARY", "SPECIAL"] as const) {
    const calibration = factors?.intervals?.[stratum];
    if (!calibration) continue;
    rows.push({
      key: `INTERVAL-${stratum}`, label: INTERVAL_LABELS[stratum], scope: "Cả cửa hàng",
      state: calibration.status === "READY" ? "IN_USE" : calibration.status, text: intervalText(calibration), calibration,
      ...(calibration.status === "WAITING" && calibration.waitingFor ? { waitingFor: calibration.waitingFor } : {}),
    });
  }
  return rows;
}

export const STATE_LABELS: Record<FactorState, string> = {
  IN_USE: "Đang dùng", NO_CHANGE: "Không cần chỉnh", NOT_HELPFUL: "Chưa dùng", WAITING: "Đang chờ dữ liệu",
};

/** A row's state as shown: a factor with enough data that only awaits its check is not said to wait for data. */
export const stateLabel = (row: Pick<FactorRow, "state" | "waitingFor">) =>
  row.state === "WAITING" && row.waitingFor === "CHECK" ? "Đang chờ kiểm chứng" : STATE_LABELS[row.state];

/** The guide's article on how a row's factor is worked out. */
export function rowGuide(key: string): GuideSection {
  if (key === "LEVEL") return "muc-ban";
  if (key === "WEEKDAY") return "thu-trong-tuan";
  if (key === "MONTH_CYCLE") return "chu-ky-thang";
  if (key === "PROMOTION") return "khuyen-mai";
  if (key.startsWith("PROMO_EVENT-")) return "khuyen-mai-dip-le";
  if (key.startsWith("EVENT-")) return "dip-le";
  if (key.startsWith("INTERVAL-")) return "khoang-du-bao";
  return "nguyen-tac-dieu-chinh";
}

const EVENT_NAMES: Record<EventGroup, string> = { tet: "Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường" };

/**
 * One sentence on the shop's own factors that moved this forecast, or null when none did in the next 28 days: a factor
 * sent for an event outside the window changes nothing and is not mentioned.
 */
export function adjustmentSentence(adjustments: ForecastAdjustments | undefined, multipliers: number[] | undefined): string | null {
  if (!adjustments || !multipliers?.some((value) => Math.abs(value - 1) > 0.005)) return null;
  const parts: string[] = [];
  if (adjustments.weekday) parts.push("thói quen mua theo thứ trong tuần");
  if (adjustments.month_cycle) parts.push("chu kỳ đầu, giữa và cuối tháng");
  if (adjustments.promotion !== undefined) parts.push(`ngày khuyến mãi ${signed(adjustments.promotion)}`);
  for (const [group, phases] of Object.entries(adjustments.events ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    if (phases.buildup !== undefined) parts.push(`trước và trong ${EVENT_NAMES[group]} ${signed(phases.buildup)}`);
    if (phases.after !== undefined) parts.push(`sau ${EVENT_NAMES[group]} ${signed(phases.after)}`);
  }
  for (const [group, phases] of Object.entries(adjustments.overlaps ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    if (phases.buildup !== undefined) parts.push(`khuyến mãi trùng ${EVENT_NAMES[group]} thêm ${signed(phases.buildup)}`);
    if (phases.after !== undefined) parts.push(`khuyến mãi ngay sau ${EVENT_NAMES[group]} thêm ${signed(phases.after)}`);
  }
  if (!parts.length) return null;
  return `Dự báo đã được chỉnh theo cách cửa hàng thực sự bán trong các lần trước: ${parts.join("; ")}.`;
}


/* ------------------------------------------------------------------ one factor's detail, part by part (Tab 3) */

export type DetailCheck = {
  title: string;
  /** What the check was made on: "Kiểm chứng trên 2 tuần gần nhất". */
  scope: string | null;
  before: string; after: string;
  /** Labels of the two figures. */
  labels: [string, string];
  passed: boolean;
  note: string;
  /** What the figures measure, when they are easy to take for something else (the range's loss). */
  hint: string | null;
};
export type DetailProgress = { label: string; value: string; met: boolean; share: number | null; hint: string };
export type FactorDetail = {
  lead: string;
  /** Facts shown as name and value, in order: the kind of week learned, the range's new bounds… */
  facts: Array<{ label: string; value: string }>;
  value: { label: string; main: string; sub: string | null } | null;
  checks: DetailCheck[];
  progress: { title: string; rows: DetailProgress[]; note: string | null } | null;
  notes: string[];
};

/**
 * "Giảm 15%" / "Tăng 37,8%" / "Giảm 4,7%" / "Không đổi": to one decimal, no ",0"; a change under the 5% a factor needs to be
 * used that would round onto 5% reads "Giảm dưới 5%", never "Giảm 5%".
 */
const changeWord = (value: number) => {
  const change = Math.abs(value - 1);
  if (change < 0.0005) return "Không đổi";
  const under = change < FACTOR_RULE.minDeviation && Math.round(change * 1000) >= Math.round(FACTOR_RULE.minDeviation * 1000);
  return `${value > 1 ? "Tăng" : "Giảm"} ${under ? "dưới 5%" : `${(change * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`}`;
};

/** One check as figures and a verdict; the relative change read from the exact errors, never the rounded ones. */
function detailCheck(
  title: string, scope: string | null, check: { before: number; after: number }, minimum: number, format: (value: number) => string, labels: [string, string], hint: string | null = null,
): DetailCheck {
  const need = `${Math.round(minimum * 100)}%`;
  const base = { title, scope, before: format(check.before), after: format(check.after), labels, hint };
  // No error before: no relative change to give, and none to claim.
  if (!(check.before > 0)) return { ...base, passed: false, note: "Sai số trước điều chỉnh bằng 0 nên không tính được mức thay đổi tương đối." };
  const change = relative(check);
  const passed = -change >= minimum;
  const note = Math.abs(change) < SAME_ERROR ? `Sai số gần như không đổi, chưa đạt yêu cầu giảm ít nhất ${need}.`
    : change < 0 ? `Sai số giảm tương đối ${about(change, minimum)}, ${passed ? "đạt" : "chưa đạt"} yêu cầu giảm ít nhất ${need}.`
      : `Sai số tăng tương đối ${about(change, minimum)}, trong khi yêu cầu là giảm ít nhất ${need}.`;
  return { ...base, passed, note };
}

const ERROR_LABELS: [string, string] = ["Sai số trước điều chỉnh", "Sai số sau điều chỉnh"];

/** The factor's multiplier, or its multipliers by weekday or part of the month. */
function detailValue(factor: ForecastFactorEstimate, label: string): FactorDetail["value"] {
  if (factor.key === "WEEKDAY" && factor.values) return { label, main: factor.values.map((value, index) => `${WEEKDAYS[index]} ${times(value)}`).join(" · "), sub: null };
  if (factor.key === "MONTH_CYCLE" && factor.values) return { label, main: factor.values.map((value, index) => `${MONTH_PHASES[index]} ${times(value)}`).join(" · "), sub: null };
  if (factor.value === null) return null;
  return { label, main: changeWord(factor.value), sub: times(factor.value) };
}

/** A condition the data must meet, as a row of progress: its count against what it needs. */
function progressRow(label: string, have: number, need: number, unitName: string): DetailProgress {
  const met = have >= need;
  return {
    label, met, share: need > 0 ? Math.min(1, have / need) : null,
    value: met ? `${have.toLocaleString("vi-VN")} ${unitName}` : `${have.toLocaleString("vi-VN")}/${need} ${unitName}`,
    hint: met ? `Yêu cầu tối thiểu: ${need} ${unitName}.` : `Cần ghi nhận thêm ít nhất ${(need - have).toLocaleString("vi-VN")} ${unitName}.`,
  };
}

const DAY_NOTE = "Một mặt hàng được ghi nhận trong một ngày đủ điều kiện được tính là một lượt mặt hàng-ngày.";
const WEEK_NOTE = "Một mặt hàng được ghi nhận trong một tuần đủ điều kiện được tính là một lượt mặt hàng-tuần.";
const CHECK_WAIT = "Đã đủ dữ liệu để học mức điều chỉnh. Hệ thống đang chờ thêm dữ liệu phù hợp để kiểm chứng trước khi sử dụng.";

/** A shop factor's detail: why it is or is not used, its multiplier, its checks, or what data it still waits for. */
function shopFactorDetail(factor: ForecastFactorEstimate, applies: boolean): FactorDetail {
  const empty: FactorDetail = { lead: "", facts: [], value: null, checks: [], progress: null, notes: [] };
  const extra = factor.key === "PROMO_EVENT";
  const scope = `Kiểm chứng trên ${checkScope(factor)}`;
  const own = (title: string) => (factor.check ? [detailCheck(title, scope, factor.check, FACTOR_RULE.minImprovement, pct, ERROR_LABELS)] : []);
  switch (factor.status) {
    case "READY": return {
      ...empty,
      lead: extra
        ? "Khi khuyến mãi trùng dịp lễ, việc điều chỉnh thêm giúp giảm sai số đạt mức yêu cầu khi kiểm chứng. Hệ thống sẽ áp dụng điều chỉnh này vào những ngày có cả hai yếu tố."
        : "Điều chỉnh đã đạt yêu cầu về dữ liệu và kết quả kiểm chứng.",
      value: detailValue(factor, applies ? "Mức điều chỉnh đang áp dụng" : "Mức điều chỉnh đã được chấp nhận"),
      checks: own("Kết quả kiểm chứng"),
    };
    case "NO_CHANGE": return {
      ...empty,
      lead: extra
        ? "Sau khi đã tính đến ảnh hưởng riêng của khuyến mãi và dịp lễ, mức cần điều chỉnh thêm dưới 5% nên hệ thống không điều chỉnh thêm."
        : "Đã có đủ dữ liệu để đánh giá, nhưng mức cần điều chỉnh dưới 5% nên hệ thống giữ nguyên dự báo đối với yếu tố này.",
      value: detailValue(factor, "Mức điều chỉnh tính được"),
    };
    case "NOT_HELPFUL": {
      const value = detailValue(factor, "Mức điều chỉnh tính được");
      if (factor.rejectedBy === "SYSTEM" && factor.systemCheck) {
        return {
          ...empty, value,
          lead: "Điều chỉnh đạt yêu cầu khi thử riêng, nhưng chưa đạt khi kết hợp với các điều chỉnh đang dùng.",
          checks: [...own("Kiểm chứng riêng"), detailCheck("Kiểm chứng kết hợp", "Tính chung với các điều chỉnh đang dùng", factor.systemCheck, FACTOR_RULE.minImprovement, pct, ERROR_LABELS)],
        };
      }
      const change = factor.check ? relative(factor.check) : null;
      const lead = change === null ? "Đã đủ dữ liệu để học, nhưng kết quả kiểm chứng chưa đạt yêu cầu nên hệ thống chưa sử dụng."
        : change > SAME_ERROR ? "Điều chỉnh đã được kiểm chứng nhưng làm dự báo lệch nhiều hơn, nên chưa được sử dụng."
          : change > -SAME_ERROR ? "Điều chỉnh chưa tạo ra sự cải thiện đáng kể khi kiểm chứng."
            : "Điều chỉnh giúp giảm sai số, nhưng chưa đạt mức cải thiện tối thiểu để sử dụng.";
      return { ...empty, lead, value, checks: own("Kết quả kiểm chứng") };
    }
    default: {
      if (factor.waitingFor === "CHECK") {
        const kept = factor.key === "WEEKDAY" ? `Hệ thống giữ riêng ${FACTOR_RULE.checkWeeks} tuần gần nhất để kiểm chứng.`
          : factor.key === "MONTH_CYCLE" ? "Hệ thống giữ riêng 2 tháng gần nhất để kiểm chứng."
            : `Hệ thống giữ riêng dữ liệu của các ${occasionName(factor)} gần nhất để kiểm chứng.`;
        const rows = factor.check && factor.key !== "WEEKDAY" && factor.key !== "MONTH_CYCLE"
          ? [progressRow("Lượt mặt hàng-ngày dành riêng để kiểm chứng", factor.check.days, FACTOR_RULE.minCheckDays, "lượt")] : [];
        return { ...empty, lead: CHECK_WAIT, notes: [kept], progress: rows.length ? { title: "Dữ liệu dùng để kiểm chứng", rows, note: DAY_NOTE } : null };
      }
      if (factor.key === "MONTH_CYCLE") {
        return {
          ...empty, lead: "Hệ thống cần thêm các tháng có đủ ngày bán thường để so sánh đầu, giữa và cuối tháng.",
          progress: { title: "Dữ liệu dùng để học điều chỉnh", rows: [progressRow("Số tháng đủ ngày bán thường", factor.evidence.occasions, factor.required.occasions, "tháng")], note: null },
        };
      }
      if (factor.key === "WEEKDAY") {
        return {
          ...empty, lead: "Hệ thống cần thêm dữ liệu bán hàng qua nhiều tuần để nhận biết thói quen mua hàng theo từng thứ.",
          progress: { title: "Dữ liệu dùng để học điều chỉnh", note: WEEK_NOTE, rows: [
            progressRow("Số tuần", factor.evidence.weeks, factor.required.weeks, "tuần"),
            progressRow("Lượt mặt hàng-tuần", factor.evidence.occasions, factor.required.occasions, "lượt"),
          ] },
        };
      }
      const name = occasionName(factor);
      const occasionsMet = factor.evidence.occasions >= factor.required.occasions;
      const daysMet = factor.evidence.days >= factor.required.days;
      const lead = !occasionsMet && daysMet
        ? `Đã đủ lượng dữ liệu bán hàng, nhưng mới ghi nhận ${factor.evidence.occasions} ${name}. Hệ thống cần ít nhất ${factor.required.occasions} ${name} để học mức điều chỉnh.`
        : occasionsMet && !daysMet
          ? `Đã đủ số ${name} để đánh giá, nhưng lượng dữ liệu bán hàng vẫn chưa đủ để học mức điều chỉnh.`
          : `Hệ thống cần thêm cả số ${name} và dữ liệu bán hàng để xác định mức điều chỉnh.`;
      return {
        ...empty, lead,
        progress: { title: "Dữ liệu dùng để học điều chỉnh", note: DAY_NOTE, rows: [
          progressRow(`Số ${name} được ghi nhận`, factor.evidence.occasions, factor.required.occasions, factor.key === "PROMOTION" ? "đợt" : "dịp"),
          progressRow("Lượt mặt hàng-ngày", factor.evidence.days, factor.required.days, "lượt"),
        ] },
      };
    }
  }
}

const RANGE_NOTE = "Hệ thống kiểm tra mức độ phù hợp của khoảng dự báo với số bán thực tế. Tỷ lệ số bán nằm trong khoảng chỉ là thông tin tham khảo, không phải tiêu chí duy nhất để quyết định sử dụng điều chỉnh.";
const TARGET_NOTE = "Hệ thống hướng tới việc khoảng 8 trên 10 kỳ dự báo có lượng bán thực tế nằm trong khoảng dự kiến. Đây là mức mục tiêu, không bảo đảm số bán của từng kỳ sẽ nằm trong khoảng.";
const LOSS_HINT = "Chỉ số này dùng để đánh giá mức độ phù hợp của giới hạn dưới và giới hạn trên của khoảng dự báo, không phải tỷ lệ số bán nằm trong khoảng.";

/** The range calibration's detail: the kind of week learned, its check on the range's loss, and the share inside for reference. */
function rangeDetail(key: string, calibration: StratumCalibration): FactorDetail {
  const facts = [{ label: "Loại tuần được học", value: key.endsWith("SPECIAL") ? "Tuần có khuyến mãi hoặc dịp lễ" : "Tuần thường" }];
  const check = calibration.check;
  const checks = check ? [detailCheck("Kết quả kiểm chứng", `Trên ${check.weeks} tuần kiểm chứng`, check, INTERVAL_RULE.minImprovement, loss, ["Sai số của khoảng trước điều chỉnh", "Sai số của khoảng sau điều chỉnh"], LOSS_HINT)] : [];
  const coverage = check
    ? [{ label: "Tỷ lệ số bán nằm trong khoảng (tham khảo)", value: `${share(check.coverageBefore)} → ${share(check.coverageAfter)}` }]
    : calibration.coverage80 === null ? [] : [{ label: "Tỷ lệ số tuần có số bán nằm trong khoảng trước đây (tham khảo)", value: share(calibration.coverage80) }];
  const notes = [RANGE_NOTE, TARGET_NOTE];
  const change = check && check.before > 0 ? (check.after - check.before) / check.before : 0;
  switch (calibration.status) {
    case "READY": return {
      lead: "Khi kiểm chứng trên các tuần gần nhất, việc điều chỉnh giúp giảm sai số của khoảng dự báo đạt mức yêu cầu nên hệ thống sử dụng.",
      facts: [...facts, { label: "Mức điều chỉnh khoảng", value: `Cận trên ${side(calibration.scales!.p90)}, cận dưới ${side(calibration.scales!.p10)}` }, ...coverage],
      value: null, checks, progress: null, notes,
    };
    case "NO_CHANGE": return { lead: "Đã đủ dữ liệu để đánh giá, nhưng mức cần điều chỉnh khoảng dự báo dưới 5% nên giữ nguyên khoảng dự báo.", facts: [...facts, ...coverage], value: null, checks, progress: null, notes };
    case "NOT_HELPFUL": return {
      lead: change > 0 ? "Việc điều chỉnh làm sai số của khoảng dự báo tăng khi kiểm chứng nên hệ thống giữ nguyên khoảng dự báo."
        : "Việc điều chỉnh chưa giúp giảm sai số của khoảng dự báo đủ 1% theo yêu cầu nên hệ thống giữ nguyên khoảng dự báo.",
      facts: [...facts, ...coverage], value: null, checks, progress: null, notes,
    };
    default: return calibration.waitingFor === "CHECK"
      ? { lead: "Đã đủ dữ liệu để học cách điều chỉnh khoảng dự báo, nhưng cần thêm dữ liệu để kiểm chứng kết quả.", facts, value: null, checks: [], progress: null,
        notes: [`Dữ liệu kiểm chứng: ${Math.round(INTERVAL_RULE.checkShare * 100)}% số tuần mới nhất được giữ riêng, tối thiểu ${INTERVAL_RULE.minCheckWeeks} tuần.`] }
      : { lead: "Chưa đủ số tuần bán hàng trọn vẹn để học cách điều chỉnh khoảng dự báo.", facts, value: null, checks: [], notes: [],
        progress: { title: "Dữ liệu dùng để học điều chỉnh", rows: [progressRow("Số tuần bán hàng trọn vẹn", calibration.weeks, calibration.requiredWeeks ?? INTERVAL_RULE.minWeeks, "tuần")], note: null } };
  }
}

/**
 * A row's detail laid out part by part, for the shop's factors and the range calibration; null for the level, whose basis is
 * in Tab 3's first block. `applies`: the factor moves a day of this forecast, so its value is called the one in use.
 */
export function factorDetail(row: FactorRow, applies: boolean): FactorDetail | null {
  if (row.key === "LEVEL") return null;
  if (row.calibration) return rangeDetail(row.key, row.calibration);
  if (row.factor) return shopFactorDetail(row.factor, applies);
  return { lead: row.text, facts: [], value: null, checks: [], progress: null, notes: [] };
}

/** A factor's guide link, named for its kind: "Tìm hiểu cách tính điều chỉnh khuyến mãi". */
export function rowGuideLabel(key: string): string {
  if (key === "LEVEL") return "Tìm hiểu cách tính mức điều chỉnh";
  if (key === "WEEKDAY") return "Tìm hiểu cách tính điều chỉnh theo thứ trong tuần";
  if (key === "MONTH_CYCLE") return "Tìm hiểu cách tính điều chỉnh theo chu kỳ tháng";
  if (key === "PROMOTION") return "Tìm hiểu cách tính điều chỉnh khuyến mãi";
  if (key.startsWith("PROMO_EVENT-")) return "Tìm hiểu cách tính điều chỉnh khuyến mãi trong dịp lễ";
  if (key.startsWith("EVENT-")) return "Tìm hiểu cách tính điều chỉnh dịp lễ";
  if (key.startsWith("INTERVAL-")) return "Tìm hiểu cách tính điều chỉnh khoảng dự báo";
  return "Tìm hiểu cách tính";
}
