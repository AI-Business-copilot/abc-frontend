import "@/styles/hr.css";

import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw, Save } from "lucide-react";
import { toast } from "react-toastify";

import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  attendanceRecords,
  getAttendanceSettings,
  saveAttendanceSettings,
  type AttendanceOccurrence,
  type AttendanceWindowSettings,
} from "@/services/hr.service";
import { useAction, useLoad } from "@/pages/purchases/shared";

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

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00+07:00`));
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

const settingFields: Array<{ key: keyof AttendanceWindowSettings; label: string }> = [
  { key: "checkInOpensBeforeMinutes", label: "Mở chấm công vào trước giờ bắt đầu (phút)" },
  { key: "checkInClosesAfterMinutes", label: "Đóng chấm công vào sau giờ bắt đầu (phút)" },
  { key: "checkOutOpensBeforeMinutes", label: "Mở chấm công ra trước giờ kết thúc (phút)" },
  { key: "checkOutClosesAfterMinutes", label: "Đóng chấm công ra sau giờ kết thúc (phút)" },
];

export function AttendanceRecordsPage() {
  const [from, setFrom] = useState(vietnamToday);
  const [to, setTo] = useState(vietnamToday);
  const rangeValid = validDateRange(from, to);
  const records = useLoad(
    () => rangeValid ? attendanceRecords(from, to) : Promise.reject(new Error("Khoảng ngày phải từ 1 đến 31 ngày.")),
    [from, to],
  );
  const settings = useLoad(getAttendanceSettings, []);
  const action = useAction((message) => toast.error(message));
  const [form, setForm] = useState<AttendanceWindowSettings | null>(null);

  useEffect(() => {
    if (settings.data) setForm(settings.data.settings);
  }, [settings.data]);

  const updateSetting = (key: keyof AttendanceWindowSettings, value: string) => {
    setForm((current) => current ? { ...current, [key]: Number(value) } : current);
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    void action.run(async () => {
      await saveAttendanceSettings(form);
      toast.success("Đã lưu khung giờ chấm công.");
      settings.reload();
      records.reload();
    });
  };

  const refresh = () => {
    records.reload();
    settings.reload();
  };

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <h1>Tổng hợp chấm công</h1>
            <p className="hr-subtitle">Đối chiếu lịch đã phân với giờ vào-ra, thời lượng làm việc và ảnh xác nhận của từng nhân viên.</p>
          </div>
          <Button disabled={records.loading || settings.loading} onClick={refresh} type="button" variant="outline">
            <RefreshCw size={15} /> Làm mới
          </Button>
        </header>

        {(records.error || settings.error || action.error) && (
          <Alert variant="destructive">{records.error || settings.error || action.error}</Alert>
        )}

        <section className="hr-panel">
          <h2 className="hr-panel-title">Khung giờ chấm công</h2>
          <p className="hr-panel-note">Thời gian được tính theo giờ Việt Nam và ca đã phân. Mỗi ảnh được chụp trực tiếp bằng camera khi nhân viên thao tác.</p>
          {settings.loading || !form ? (
            <div className="hr-empty"><strong>Đang tải cài đặt…</strong></div>
          ) : (
            <form className="hr-modal-body" onSubmit={save}>
              <div className="hr-form-grid">
                {settingFields.map(({ key, label }) => (
                  <div className="hr-field" key={key}>
                    <label htmlFor={`attendance-${key}`}>{label}</label>
                    <input
                      className="hr-input"
                      id={`attendance-${key}`}
                      max={1440}
                      min={0}
                      onChange={(event) => updateSetting(key, event.target.value)}
                      required
                      type="number"
                      value={form[key]}
                    />
                  </div>
                ))}
              </div>
              <div className="hr-modal-footer">
                <Button disabled={action.busy} type="submit"><Save size={15} /> Lưu khung giờ</Button>
              </div>
            </form>
          )}
        </section>

        <section className="hr-panel">
          <h2 className="hr-panel-title">Lượt làm theo lịch</h2>
          <p className="hr-panel-note">Lượt không có chấm công sau khi hết hạn vào ca được đánh dấu “Chưa chấm công”. Khoảng truy vấn tối đa 31 ngày.</p>
          <div className="hr-toolbar">
            <div className="hr-toolbar-group">
              <label className="hr-toolbar-label" htmlFor="attendance-records-from">Từ</label>
              <input className="hr-input" id="attendance-records-from" max={to} min={dayOffset(to, -30)} onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
              <label className="hr-toolbar-label" htmlFor="attendance-records-to">Đến</label>
              <input className="hr-input" id="attendance-records-to" max={dayOffset(from, 30)} min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </div>
            <span className="hr-chip">{records.data?.occurrences.length ?? 0} lượt</span>
          </div>

          {records.loading ? (
            <div className="hr-empty"><strong>Đang tải dữ liệu chấm công…</strong></div>
          ) : records.data?.occurrences.length ? (
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Ngày</th>
                    <th>Nhân viên</th>
                    <th>Ca được phân</th>
                    <th>Vào ca</th>
                    <th>Ra ca</th>
                    <th>Thời gian thực tế</th>
                    <th>Đi trễ / về sớm</th>
                    <th>Trạng thái</th>
                    <th>Ảnh xác nhận</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data.occurrences.map((occurrence) => (
                    <tr key={`${occurrence.employee.id}-${occurrence.scheduleId}-${occurrence.workDate}-${occurrence.id ?? "planned"}`}>
                      <td>{dateLabel(occurrence.workDate)}</td>
                      <td className="hr-cell-main">
                        {occurrence.employee.fullName}
                        <span className="hr-cell-sub">{occurrence.employee.code}</span>
                      </td>
                      <td className="hr-cell-main">
                        {occurrence.shiftName}
                        <span className="hr-cell-sub">{time(occurrence.scheduledStartAt)}–{time(occurrence.scheduledEndAt)}</span>
                      </td>
                      <td>{time(occurrence.checkInAt)}</td>
                      <td>{time(occurrence.checkOutAt)}</td>
                      <td>{occurrence.id ? duration(occurrence.actualMinutes) : "—"}</td>
                      <td>
                        <span className="hr-cell-sub">Trễ {occurrence.lateMinutes} phút</span>
                        <span className="hr-cell-sub">Sớm {occurrence.earlyLeaveMinutes} phút</span>
                      </td>
                      <td>
                        <span className={`hr-chip ${occurrence.status === "ABSENT" ? "warn" : occurrence.status === "COMPLETE" ? "active" : ""}`}>
                          {statusLabel[occurrence.status]}
                        </span>
                      </td>
                      <td>
                        <div className="hr-actions-row">
                          {occurrence.checkInPhotoUrl && <a className="text-sm font-medium text-[var(--erp-primary)] underline underline-offset-2" href={occurrence.checkInPhotoUrl} rel="noreferrer" target="_blank">Ảnh vào</a>}
                          {occurrence.checkOutPhotoUrl && <a className="text-sm font-medium text-[var(--erp-primary)] underline underline-offset-2" href={occurrence.checkOutPhotoUrl} rel="noreferrer" target="_blank">Ảnh ra</a>}
                          {!occurrence.checkInPhotoUrl && !occurrence.checkOutPhotoUrl && "—"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !records.error ? (
            <div className="hr-empty"><strong>Chưa có lịch làm việc trong khoảng này</strong></div>
          ) : null}
        </section>
      </div>
    </AppLayout>
  );
}
