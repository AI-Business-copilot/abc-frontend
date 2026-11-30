import { Boxes, CalendarClock, PackageX, TrendingDown, type LucideIcon } from "lucide-react";

import type { InsightGroup, InsightSeverity, InsightSummary } from "@/api/ai-insights";
import { money } from "@/pages/purchases/shared";
import { GROUP_INFO, GROUP_ORDER, SEVERITY_LABELS, SEVERITY_ORDER } from "./labels";

const ICONS: Record<InsightGroup, LucideIcon> = { out_of_stock: PackageX, expiry: CalendarClock, excess: Boxes, declining: TrendingDown };

export function worstSeverity(bySeverity: Partial<Record<InsightSeverity, number>>): InsightSeverity | null {
  return SEVERITY_ORDER.find((level) => (bySeverity[level] ?? 0) > 0) ?? null;
}

export function summarySentence(summary: InsightSummary) {
  const parts = GROUP_ORDER.filter((group) => summary.byGroup[group].count > 0)
    .map((group) => `${summary.byGroup[group].count.toLocaleString("vi-VN")} ${GROUP_INFO[group].title.toLocaleLowerCase("vi")}`);
  return parts.length
    ? `Hôm nay có ${summary.totalActive.toLocaleString("vi-VN")} việc cần chú ý: ${parts.join(", ")}.`
    : "Chưa phát hiện vấn đề nào cần chú ý.";
}

export function GroupCards({ summary, active, onSelect }: {
  summary: InsightSummary | undefined; active: InsightGroup | ""; onSelect: (group: InsightGroup | "") => void;
}) {
  return (
    <div className="td-groups" role="group" aria-label="Nhóm việc cần chú ý">
      {GROUP_ORDER.map((group) => {
        const info = GROUP_INFO[group];
        const data = summary?.byGroup[group];
        const Icon = ICONS[group];
        const worst = data ? worstSeverity(data.bySeverity) : null;
        const value = !data ? "—" : group === "declining" ? `${data.count.toLocaleString("vi-VN")} mặt hàng` : data.valueAtRisk > 0 ? money(data.valueAtRisk) : "—";
        return (
          <button
            aria-pressed={active === group}
            className={`td-group${active === group ? " active" : ""}${worst ? ` sev-${worst.toLowerCase()}` : ""}`}
            key={group}
            onClick={() => onSelect(active === group ? "" : group)}
            title={info.valueNote}
            type="button"
          >
            <span className="td-group-icon"><Icon aria-hidden="true" size={18} /></span>
            <span className="td-group-title">{info.title}</span>
            <small className="td-group-question">{info.question}</small>
            <strong className="td-group-count">{data ? data.count.toLocaleString("vi-VN") : "—"}</strong>
            <span className="td-group-severity">{worst ? <>Mức cao nhất: <b>{SEVERITY_LABELS[worst]}</b></> : data ? "Không có cảnh báo" : ""}</span>
            {group !== "declining" && <span className="td-group-value"><em>{info.valueLabel}</em> {value}</span>}
          </button>
        );
      })}
    </div>
  );
}
