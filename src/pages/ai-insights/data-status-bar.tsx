import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import type { InsightSummary } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { formatDate } from "./today/describe-finding";

const HIDDEN_WARNINGS = new Set(["FORECAST_SYNTHETIC_MODEL", "FORECAST_UNAVAILABLE"]);
const WARNING_ACTIONS: Record<string, { label: string; to: string }> = {
  FORECAST_OVERDUE_PO: { label: "Xem đơn nhập hàng", to: "/purchases" },
  NO_SALES_DATA: { label: "Xem đơn bán", to: "/sales" },
};

export type DataStatus = "loading" | "unavailable" | "never" | "running" | "failed" | "stale" | "ready";

export function dataStatus(summary: InsightSummary | undefined, loading: boolean): DataStatus {
  if (!summary) return loading ? "loading" : "unavailable";
  const run = summary.latestRun;
  if (!run) return "never";
  if (run.status === "RUNNING") return "running";
  if (run.status === "FAILED") return "failed";
  return summary.stale ? "stale" : "ready";
}

const dateTimeParts = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" });
const time = (value: string | null | undefined) => {
  if (!value) return null;
  const parts = dateTimeParts.formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ngày ${get("day")}/${get("month")}`;
};

/** The single place that tells the owner how fresh and complete the analysis is. */
export function DataStatusBar({ summary, loading, canManage, busy, onRun }: {
  summary: InsightSummary | undefined; loading: boolean; canManage: boolean; busy: boolean; onRun: () => void;
}) {
  const [open, setOpen] = useState(false);
  const status = dataStatus(summary, loading);
  const run = summary?.latestRun;
  const warnings = summary?.warnings.filter((warning) => !HIDDEN_WARNINGS.has(warning.code)) ?? [];
  const forecastDown = summary?.warnings.find((warning) => warning.code === "FORECAST_UNAVAILABLE");
  const tone = status === "ready" ? "ok" : status === "loading" || status === "running" ? "info" : status === "stale" ? "warn" : "error";
  const Icon = status === "ready" ? CheckCircle2 : status === "loading" || status === "running" ? Loader2 : status === "stale" ? AlertTriangle : XCircle;
  const run_ = canManage ? (
    <Button disabled={busy || status === "running"} onClick={onRun} size="sm" type="button" variant={status === "ready" ? "outline" : "default"}>
      <RefreshCw size={14} /> {busy ? "Đang xử lý…" : status === "never" ? "Phân tích lần đầu" : "Phân tích lại"}
    </Button>
  ) : null;

  const message = (() => {
    switch (status) {
      case "loading": return "Đang tải thông tin phân tích…";
      case "unavailable": return "Chưa tải được thông tin phân tích. Hãy tải lại trang.";
      case "never": return canManage ? "Chưa từng phân tích. Hãy chạy phân tích lần đầu để có cảnh báo." : "Chưa từng phân tích. Hãy nhờ chủ cửa hàng chạy phân tích lần đầu.";
      case "running": return "Đang phân tích; các cảnh báo bên dưới có thể chưa được cập nhật.";
      case "failed": return `Lần phân tích gần nhất không thành công. Cảnh báo bên dưới có thể là kết quả cũ. ${canManage ? "Hãy thử phân tích lại." : "Hãy nhờ người quản lý kiểm tra."}`;
      case "stale": return `Dữ liệu phân tích đã cũ${run?.finishedAt ? ` (lần cuối ${time(run.finishedAt)})` : ""}. ${canManage ? "Hãy bấm “Phân tích lại”." : "Liên hệ chủ cửa hàng để cập nhật."}`;
      default: return `Dữ liệu bán đến hết ${formatDate(run?.dataAsOf)}${run?.finishedAt ? ` · Phân tích lúc ${time(run.finishedAt)}` : ""} · Tồn kho là số liệu tại thời điểm phân tích, không phải tồn hiện tại.`;
    }
  })();

  return (
    <section aria-label="Tình trạng dữ liệu" className={`td-status ${tone}`} role="status">
      <div className="td-status-main">
        <Icon aria-hidden="true" className={status === "running" || status === "loading" ? "td-spin" : ""} size={18} />
        <p>{message}</p>
        {run_}
      </div>
      {forecastDown && <p className="td-status-extra">{forecastDown.message}</p>}
      {warnings.length > 0 && (
        <div className="td-status-warnings">
          <button aria-expanded={open} onClick={() => setOpen(!open)} type="button">Có {warnings.length} lưu ý về dữ liệu {open ? "▲" : "▼"}</button>
          {open && <ul>{warnings.map((warning) => {
            const action = WARNING_ACTIONS[warning.code];
            return <li key={warning.code}>
              {warning.code === "NO_SALES_DATA" ? "Chưa có dữ liệu bán tại quầy trong 60 ngày gần nhất." : warning.message}
              {action && <> <Link to={action.to}>{action.label}</Link></>}
            </li>;
          })}</ul>}
        </div>
      )}
    </section>
  );
}
