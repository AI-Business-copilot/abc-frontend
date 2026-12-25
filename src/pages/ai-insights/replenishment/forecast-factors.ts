import type {
  BehaviourDimension, EventGroup, ForecastAdjustments, ForecastCorrection, ForecastFactorEstimate, ForecastFactors, IntervalStratum, ProductSegment, Reaction,
  StratumCalibration,
} from "@/api/ai-insights";
import type { GuideSection } from "../today/guide-link";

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
const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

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
};

const percent = (value: number) => `${Math.round(Math.abs(value - 1) * 100)}%`;
const signed = (value: number) => `${value >= 1 ? "+" : "−"}${percent(value)}`;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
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

function waitingText(factor: ForecastFactorEstimate): string {
  if (factor.key === "MONTH_CYCLE") {
    return factor.waitingFor === "CHECK"
      ? "Đủ dữ liệu, đang chờ kiểm chứng trên 2 tháng gần nhất."
      : `Đang chờ thêm dữ liệu: ${factor.evidence.occasions}/${factor.required.occasions} tháng đủ ngày bán thường để so sánh.`;
  }
  if (factor.waitingFor === "CHECK") {
    return factor.key === "WEEKDAY"
      ? "Đủ dữ liệu, đang chờ kiểm chứng trên 2 tuần gần nhất."
      : `Đủ dữ liệu, đang chờ các ${occasionName(factor)} gần nhất đủ ngày bán để kiểm chứng.`;
  }
  const parts: string[] = [];
  if (factor.required.weeks) parts.push(`${factor.evidence.weeks}/${factor.required.weeks} tuần`);
  if (factor.key === "WEEKDAY") parts.push(`${factor.evidence.occasions}/${factor.required.occasions} lượt sản phẩm-tuần`);
  else {
    parts.push(`${factor.evidence.occasions}/${factor.required.occasions} ${occasionName(factor)}`);
    parts.push(`${factor.evidence.days}/${factor.required.days} ngày bán`);
  }
  return `Đang chờ thêm dữ liệu: ${parts.join(", ")}.`;
}

function effectText(factor: ForecastFactorEstimate): string {
  if (factor.key === "WEEKDAY" && factor.values) {
    return factor.values.map((value, index) => `${WEEKDAYS[index]} ×${fmt(value)}`).join(" · ");
  }
  if (factor.key === "MONTH_CYCLE" && factor.values) {
    return factor.values.map((value, index) => `${MONTH_PHASES[index]} ×${fmt(value)}`).join(" · ");
  }
  if (factor.value === null) return "";
  if (factor.key === "PROMO_EVENT") {
    const all = factor.combined ? `; tính chung cả khuyến mãi và dịp: ×${fmt(factor.combined)} so với mô hình` : "";
    return `bán thực ${factor.value >= 1 ? "cao" : "thấp"} hơn ${percent(factor.value)} so với nhân riêng hệ số khuyến mãi và hệ số dịp${all}`;
  }
  return factor.value >= 1 ? `bán thực cao hơn dự báo ${percent(factor.value)}` : `bán thực thấp hơn dự báo ${percent(factor.value)}`;
}

export function factorState(factor: ForecastFactorEstimate): FactorState {
  return factor.status === "READY" ? "IN_USE" : factor.status;
}

export function factorText(factor: ForecastFactorEstimate): string {
  const effect = effectText(factor);
  const where = factor.key === "WEEKDAY" ? "2 tuần gần nhất" : factor.key === "MONTH_CYCLE" ? "2 tháng gần nhất" : `các ${occasionName(factor)} gần nhất`;
  const check = factor.check ? ` Thử trên ${where}: sai lệch ${Math.round(factor.check.before * 100)}% → ${Math.round(factor.check.after * 100)}%.` : "";
  switch (factor.status) {
    case "READY": return `Đủ dữ liệu và đã kiểm chứng (${effect}), nên dự báo những ngày này được chỉnh theo.${check}`;
    case "NO_CHANGE": return factor.key === "PROMO_EVENT"
      ? "Đủ dữ liệu, nhân hệ số khuyến mãi với hệ số dịp đã sát với thực tế nên không cần chỉnh thêm."
      : "Đủ dữ liệu, dự báo đã sát với thực tế nên không cần chỉnh.";
    case "NOT_HELPFUL": {
      if (factor.rejectedBy === "SYSTEM" && factor.systemCheck) {
        const system = ` Thử trên ${where}, tính cả các hệ số đang dùng: sai lệch ${Math.round(factor.systemCheck.before * 100)}% → ${Math.round(factor.systemCheck.after * 100)}%.`;
        return `Đủ dữ liệu (${effect}) nhưng khi tính chung với các hệ số đang dùng, dự báo không sát hơn, nên chưa dùng.${system}`;
      }
      return `Đủ dữ liệu (${effect}) nhưng chỉnh thử không làm dự báo sát hơn, nên chưa dùng.${check}`;
    }
    default: return waitingText(factor);
  }
}

function levelRow(correction: ForecastCorrection | undefined): FactorRow {
  const base = { key: "LEVEL", label: "Mức bán chung", scope: "Riêng sản phẩm này" };
  if (!correction) return { ...base, state: "WAITING", text: "Chưa có đối chiếu cho sản phẩm này." };
  switch (correction.reason) {
    case "APPLIED": return { ...base, state: "IN_USE", text: `Đang dùng: dự báo được nhân ×${fmt(correction.scale)} theo ${correction.windows} tuần đối chiếu, chỉ tính những ngày không khuyến mãi, không dịp lễ.` };
    case "SMALL_DEVIATION": return { ...base, state: "NO_CHANGE", text: "Dự báo đã sát với thực tế nên không cần chỉnh." };
    case "INCONSISTENT": return { ...base, state: "NOT_HELPFUL", text: "Các tuần gần đây lệch không cùng chiều nên chưa chỉnh." };
    case "WITHIN_NOISE": return { ...base, state: "NO_CHANGE", text: "Độ lệch vẫn nằm trong mức dao động ngẫu nhiên của lượng bán này nên chưa chỉnh." };
    default: return {
      ...base, state: "WAITING",
      text: correction.modelSince
        ? `Mô hình dự báo vừa được cập nhật, đang chờ đủ 2 tuần so sánh của mô hình mới (đã có ${correction.windows}/2 tuần, mô hình mới dự báo từ ngày ${dayMonth(correction.modelSince)}).`
        : `Đang chờ thêm dữ liệu: ${correction.windows}/2 tuần so sánh được.`,
    };
  }
}

const share = (value: number) => `${Math.round(value * 100)}%`;
const side = (scale: number) => (Math.abs(scale - 1) < 0.005 ? "giữ nguyên" : `${scale > 1 ? "nới rộng" : "thu hẹp"} ${percent(scale)}`);

/** How the shop's expected range for one kind of week is calibrated, in words. */
export function intervalText(calibration: StratumCalibration): string {
  const shown = calibration.coverage80 === null ? "" : ` Trước đây ${share(calibration.coverage80)} số tuần nằm trong khoảng dự kiến (cam kết 80%).`;
  const check = calibration.check
    ? ` Thử trên ${calibration.check.weeks} tuần gần nhất: tỷ lệ nằm trong khoảng ${share(calibration.check.coverageBefore)} → ${share(calibration.check.coverageAfter)}.`
    : "";
  switch (calibration.status) {
    case "READY": {
      const scales = calibration.scales!;
      return `Đang dùng: cận trên ${side(scales.p90)}, cận dưới ${side(scales.p10)}.${shown}${check}`;
    }
    case "NO_CHANGE": return `Khoảng dự kiến đã khớp với thực tế nên không cần chỉnh.${shown}`;
    case "NOT_HELPFUL": return `Đủ dữ liệu nhưng chỉnh thử không làm khoảng dự kiến sát hơn trên các tuần gần nhất, nên chưa dùng.${shown}${check}`;
    default: return calibration.waitingFor === "CHECK"
      ? "Đủ dữ liệu, đang chờ đủ tuần gần nhất để kiểm chứng."
      : `Đang chờ thêm dữ liệu: ${calibration.weeks}/${calibration.requiredWeeks ?? 60} tuần trọn vẹn.`;
  }
}

const INTERVAL_LABELS: Record<IntervalStratum, string> = {
  ORDINARY: "Khoảng dự kiến — tuần thường", SPECIAL: "Khoảng dự kiến — tuần có khuyến mãi hoặc dịp",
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
      state: factorState(factor), text: factorText(factor),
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
      state: calibration.status === "READY" ? "IN_USE" : calibration.status, text: intervalText(calibration),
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
  return "dieu-chinh";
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
