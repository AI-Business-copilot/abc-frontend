import "@/styles/hr.css";

import { useState } from "react";
import { CalendarClock, Camera, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";

import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AttendanceCameraModal } from "@/pages/hr/attendance-camera-modal";
import { useLoad } from "@/pages/purchases/shared";
import {
  checkIn,
  checkOut,
  myAttendance,
  type AttendanceOccurrence,
} from "@/services/hr.service";

type CaptureAction = "check-in" | "check-out";

function dayOffset(value: string, offset: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return undefined;
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function validDateRange(from: string, to: string) {
  const days = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000;
  return Number.isInteger(days) && days >= 0 && days < 31;
}

function vietnamToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function time(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(value))
    : "—";
}

function dateLabel(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(`${value}T00:00:00+07:00`))
    : "—";
}

function duration(minutes: number) {
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}

const statusLabel: Record<AttendanceOccurrence["status"], string> = {
  SCHEDULED: "Theo lịch",
  ABSENT: "Chưa chấm công",
  IN_PROGRESS: "Đang làm",
  COMPLETE: "Đã chấm công đủ",
};

export function MyAttendancePage() {
  const [from, setFrom] = useState(vietnamToday);
  const [to, setTo] = useState(() => dayOffset(vietnamToday(), 6) ?? vietnamToday());
  const [target, setTarget] = useState<{ occurrence: AttendanceOccurrence; action: CaptureAction } | null>(null);
  const [saving, setSaving] = useState(false);
  const rangeValid = validDateRange(from, to);
  const result = useLoad(
    () => rangeValid ? myAttendance(from, to) : Promise.reject(new Error("Khoảng ngày phải từ 1 đến 31 ngày.")),
    [from, to],
  );

  const submitPhoto = async (photo: Blob) => {
    if (!target || !target.occurrence.workDate) return;
    setSaving(true);
    try {
      if (target.action === "check-in") {
        if (!target.occurrence.scheduleId) throw new Error("Không tìm thấy lịch ca được phân. Hãy tải lại trang hoặc báo quản lý.");
        await checkIn(target.occurrence.scheduleId, target.occurrence.workDate, photo);
        toast.success("Đã ghi nhận vào ca.");
      } else {
        if (!target.occurrence.id) throw new Error("Không tìm thấy lượt chấm công. Hãy tải lại trang.");
        await checkOut(target.occurrence.id, photo);
        toast.success("Đã ghi nhận kết thúc ca.");
      }
      setTarget(null);
      result.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể ghi nhận chấm công.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <h1>Lịch ca của tôi</h1>
            <p className="hr-subtitle">Ca làm hiển thị theo lịch chủ doanh nghiệp đã phân. Chấm công cần ảnh chụp trực tiếp từ camera.</p>
          </div>
          <Button disabled={result.loading} onClick={() => result.reload()} type="button" variant="outline">
            <RefreshCw size={15} /> Làm mới
          </Button>
        </header>

        {result.error && <Alert variant="destructive">{result.error}</Alert>}

        <section className="hr-toolbar">
          <div className="hr-toolbar-group">
            <CalendarClock aria-hidden="true" size={17} />
            <label className="hr-toolbar-label" htmlFor="my-attendance-from">Từ</label>
            <input className="hr-input" id="my-attendance-from" max={to} min={dayOffset(to, -30)} onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
            <label className="hr-toolbar-label" htmlFor="my-attendance-to">Đến</label>
            <input className="hr-input" id="my-attendance-to" max={dayOffset(from, 30)} min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} />
          </div>
          {result.data && <span className="hr-chip">{result.data.employee.fullName} · {result.data.employee.code}</span>}
        </section>

        {result.loading ? (
          <div className="hr-empty"><strong>Đang tải lịch ca…</strong></div>
        ) : result.data?.occurrences.length ? (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Ca được phân</th>
                  <th>Trạng thái</th>
                  <th>Vào ca</th>
                  <th>Ra ca</th>
                  <th>Thời gian thực tế</th>
                  <th>Đi trễ / về sớm</th>
                  <th>Chấm công</th>
                </tr>
              </thead>
              <tbody>
                {result.data.occurrences.map((occurrence) => (
                  <tr key={`${occurrence.scheduleId}-${occurrence.workDate}-${occurrence.id ?? "planned"}`}>
                    <td>{dateLabel(occurrence.workDate)}</td>
                    <td className="hr-cell-main">
                      {occurrence.shiftName}
                      <span className="hr-cell-sub">{time(occurrence.scheduledStartAt)}–{time(occurrence.scheduledEndAt)}</span>
                    </td>
                    <td>
                      <span className={`hr-chip ${occurrence.status === "ABSENT" ? "warn" : occurrence.status === "COMPLETE" ? "active" : ""}`}>
                        {statusLabel[occurrence.status]}
                      </span>
                    </td>
                    <td>{time(occurrence.checkInAt)}{occurrence.checkInPhotoUrl && <a className="hr-cell-sub underline" href={occurrence.checkInPhotoUrl} rel="noreferrer" target="_blank">Ảnh vào ca</a>}</td>
                    <td>{time(occurrence.checkOutAt)}{occurrence.checkOutPhotoUrl && <a className="hr-cell-sub underline" href={occurrence.checkOutPhotoUrl} rel="noreferrer" target="_blank">Ảnh ra ca</a>}</td>
                    <td>{occurrence.id ? duration(occurrence.actualMinutes) : "—"}</td>
                    <td>
                      <span className="hr-cell-sub">Trễ {occurrence.lateMinutes} phút</span>
                      <span className="hr-cell-sub">Sớm {occurrence.earlyLeaveMinutes} phút</span>
                    </td>
                    <td>
                      {occurrence.canCheckIn && (
                        <Button onClick={() => setTarget({ occurrence, action: "check-in" })} size="sm" type="button">
                          <Camera size={14} /> Vào ca
                        </Button>
                      )}
                      {occurrence.canCheckOut && (
                        <Button onClick={() => setTarget({ occurrence, action: "check-out" })} size="sm" type="button">
                          <Camera size={14} /> Kết thúc ca
                        </Button>
                      )}
                      {occurrence.overlapBlocked && (
                        <span className="hr-cell-sub">Trùng khung giờ với ca khác — chỉ một ca trong nhóm trùng giờ được chấm công.</span>
                      )}
                      {!occurrence.canCheckIn && !occurrence.canCheckOut && !occurrence.overlapBlocked && <span className="hr-cell-sub">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !result.error ? (
          <div className="hr-empty">
            <strong>Chưa có ca được phân trong khoảng này</strong>
            <p>Liên hệ chủ doanh nghiệp nếu lịch làm việc của bạn chưa được cập nhật.</p>
          </div>
        ) : null}
      </div>

      <AttendanceCameraModal
        confirmLabel={target?.action === "check-in" ? "Xác nhận vào ca" : "Xác nhận ra ca"}
        onClose={() => { if (!saving) setTarget(null); }}
        onConfirm={submitPhoto}
        open={target !== null}
        saving={saving}
        title={target?.action === "check-in" ? "Chụp ảnh vào ca" : "Chụp ảnh kết thúc ca"}
      />
    </AppLayout>
  );
}
