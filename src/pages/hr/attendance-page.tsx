import "@/styles/hr.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, Clock, Download, Pencil, Plus, RefreshCw, Trash2, Upload, Users } from "lucide-react";
import { toast } from "react-toastify";

import { useConfirm } from "@/components/common/confirm-provider";
import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { today, useAction, useLoad } from "@/pages/purchases/shared";
import {
  assignSchedule,
  createHoliday,
  createSchedule,
  createShift,
  deleteHoliday,
  deleteSchedule,
  deleteShift,
  downloadAttendanceTemplate,
  holidayDateLabel,
  importAttendance,
  listEmployees,
  listHolidays,
  listSchedules,
  listShifts,
  updateSchedule,
  updateShift,
  type AttendanceImportSummary,
  type Employee,
  type Holiday,
  type Shift,
  type WorkSchedule,
} from "@/services/hr.service";

type Tab = "shifts" | "holidays" | "schedules";
type ScheduleView = "list" | "timetable";
type TimetableRange = "week" | "month" | "year";

// Backend dung getUTCDay(): CN = 0, T2 = 1 ... T7 = 6.
const weekdayOptions = [
  { value: 1, label: "T2" },
  { value: 2, label: "T3" },
  { value: 3, label: "T4" },
  { value: 4, label: "T5" },
  { value: 5, label: "T6" },
  { value: 6, label: "T7" },
  { value: 0, label: "CN" },
];

function weekdayLabels(values: number[]) {
  return weekdayOptions
    .filter((option) => values.includes(option.value))
    .map((option) => option.label)
    .join(", ");
}

function calculatedShiftDuration(startTime: string, endTime: string) {
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!validTime.test(startTime) || !validTime.test(endTime)) return "—";
  const minutes = (time: string) => {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  };
  let durationMinutes = minutes(endTime) - minutes(startTime);
  if (durationMinutes <= 0) durationMinutes += 24 * 60;
  return `${Math.floor(durationMinutes / 60)} giờ ${durationMinutes % 60} phút`;
}

function endDateForCycles(startDate: string, repeatUnit: "WEEK" | "MONTH" | "ONCE", cycles: number) {
  if (!startDate || !Number.isInteger(cycles) || cycles < 1) return "";
  const start = new Date(`${startDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) return "";
  if (repeatUnit === "ONCE") return startDate;
  if (repeatUnit === "MONTH") {
    return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + cycles, 0))
      .toISOString()
      .slice(0, 10);
  }
  start.setUTCDate(start.getUTCDate() + cycles * 7 - 1);
  return start.toISOString().slice(0, 10);
}

function scheduleRepeatLabel(schedule: WorkSchedule) {
  if (schedule.repeatUnit === "ONCE") return `Một lần · ${schedule.startDate}`;
  if (schedule.repeatUnit === "DAY") {
    return `Lịch cũ · ngày ${schedule.monthDays.length ? schedule.monthDays.join(", ") : "chưa chọn"}`;
  }
  if (schedule.repeatUnit === "MONTH") {
    return `Hằng tháng · ngày ${schedule.monthDays.length ? schedule.monthDays.join(", ") : "chưa chọn"}`;
  }
  return `Hằng tuần · ${schedule.weekdays.length ? weekdayLabels(schedule.weekdays) : "chưa chọn thứ"}`;
}

const DAY_MS = 86_400_000;

function parseDateKey(value: string) {
  const result = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(result.getTime()) ? null : result;
}

function dateKey(value: Date) {
  return value.toISOString().slice(0, 10);
}

function addDays(value: Date, days: number) {
  const result = new Date(value.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function startOfWeek(value: Date) {
  return addDays(value, -((value.getUTCDay() + 6) % 7));
}

function startOfMonth(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function weekdayShort(value: Date) {
  return ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][value.getUTCDay()];
}

function formatDay(value: Date) {
  return `${String(value.getUTCDate()).padStart(2, "0")}/${String(value.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatFullDay(value: Date) {
  return `${formatDay(value)}/${value.getUTCFullYear()}`;
}

function scheduleOccursOn(schedule: WorkSchedule, value: Date, holidayId?: string) {
  if (schedule.status !== "ACTIVE") return false;
  const key = dateKey(value);
  if (key < schedule.startDate) return false;
  if (schedule.endDate && key > schedule.endDate) return false;
  if (holidayId && !schedule.workingHolidayIds.includes(holidayId)) return false;
  if (schedule.repeatUnit === "ONCE") return key === schedule.startDate;

  const start = parseDateKey(schedule.startDate);
  if (!start) return false;
  const interval = Math.max(1, schedule.repeatCount || 1);
  const dayOffset = Math.round((Date.UTC(
    value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(),
  ) - Date.UTC(
    start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(),
  )) / DAY_MS);

  if (schedule.repeatUnit === "MONTH") {
    const monthOffset = (value.getUTCFullYear() - start.getUTCFullYear()) * 12
      + value.getUTCMonth() - start.getUTCMonth();
    return monthOffset >= 0
      && monthOffset % interval === 0
      && schedule.monthDays.includes(value.getUTCDate());
  }
  if (schedule.repeatUnit === "WEEK") {
    return Math.floor(dayOffset / 7) % interval === 0
      && schedule.weekdays.includes(value.getUTCDay());
  }

  // Kieu lap cu: moi N ngay, giu de hien thi dung du lieu da tao truoc day.
  return dayOffset % interval === 0 && schedule.monthDays.includes(value.getUTCDate());
}

function scheduleTone(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % 4;
}

function TimetableGrid({
  days,
  shifts,
  schedules,
  holidays,
  compact = false,
}: {
  days: Date[];
  shifts: Shift[];
  schedules: WorkSchedule[];
  holidays: Holiday[];
  compact?: boolean;
}) {
  const activeSchedules = useMemo(
    () => schedules.filter((schedule) => schedule.status === "ACTIVE"),
    [schedules],
  );
  const holidayByDay = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const holiday of holidays) map.set(`${holiday.month}-${holiday.day}`, holiday);
    return map;
  }, [holidays]);
  const entries = useMemo(() => {
    const map = new Map<string, WorkSchedule[]>();
    for (const shift of shifts) {
      const shiftSchedules = activeSchedules.filter((schedule) => schedule.shiftId === shift.id);
      for (const day of days) {
        const holiday = holidayByDay.get(`${day.getUTCMonth() + 1}-${day.getUTCDate()}`);
        const matched = shiftSchedules.filter((schedule) => scheduleOccursOn(schedule, day, holiday?.id));
        if (matched.length) map.set(`${shift.id}:${dateKey(day)}`, matched);
      }
    }
    return map;
  }, [activeSchedules, days, holidayByDay, shifts]);
  const todayKey = today();
  const limit = compact ? 2 : 3;

  return (
    <div className={`hr-timetable-wrap${compact ? " compact" : ""}`}>
      <table className="hr-timetable">
        <thead>
          <tr>
            <th className="hr-timetable-corner" scope="col">Ca làm việc</th>
            {days.map((day) => {
              const holiday = holidayByDay.get(`${day.getUTCMonth() + 1}-${day.getUTCDate()}`);
              const classes = [
                dateKey(day) === todayKey ? "is-today" : "",
                holiday ? "is-holiday" : "",
              ].filter(Boolean).join(" ");
              return (
                <th className={classes} key={dateKey(day)} scope="col" title={holiday?.name}>
                  <span className="hr-timetable-day">{day.getUTCDate()}</span>
                  <span className="hr-timetable-weekday">{weekdayShort(day)}</span>
                  {holiday && <span className="hr-timetable-holiday">{holiday.name}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shifts.map((shift) => (
            <tr className={shift.isActive ? "" : "is-inactive"} key={shift.id}>
              <th className="hr-timetable-shift" scope="row">
                <strong>{shift.name}</strong>
                <small>{shift.startTime}–{shift.endTime}</small>
              </th>
              {days.map((day) => {
                const holiday = holidayByDay.get(`${day.getUTCMonth() + 1}-${day.getUTCDate()}`);
                const matched = entries.get(`${shift.id}:${dateKey(day)}`) ?? [];
                const classes = [
                  dateKey(day) === todayKey ? "is-today" : "",
                  holiday ? "is-holiday" : "",
                ].filter(Boolean).join(" ");
                return (
                  <td className={classes} key={`${shift.id}-${dateKey(day)}`}>
                    <div className="hr-timetable-cell">
                      {matched.slice(0, limit).map((schedule) => {
                        const names = schedule.employees.map((employee) => employee.fullName);
                        const shortNames = names.slice(0, 2)
                          .map((name) => name.split(/\s+/).slice(-1)[0])
                          .join(", ");
                        return (
                          <span
                            className={`hr-timetable-event tone-${scheduleTone(schedule.id)}`}
                            key={schedule.id}
                            title={`${schedule.name}${names.length ? ` · ${names.join(", ")}` : " · Chưa gán nhân viên"}`}
                          >
                            <strong>{schedule.name}</strong>
                            {names.length > 0 && (
                              <small>{shortNames}{names.length > 2 ? ` +${names.length - 2}` : ""}</small>
                            )}
                          </span>
                        );
                      })}
                      {matched.length > limit && (
                        <span className="hr-timetable-more">+{matched.length - limit} lịch</span>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AttendancePage() {
  const { can } = usePermissions();
  const canManage = can("attendance.manage");
  const action = useAction((message) => toast.error(message));
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>("shifts");
  const [creatingShift, setCreatingShift] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [creatingHoliday, setCreatingHoliday] = useState(false);
  const [creatingSchedule, setCreatingSchedule] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<WorkSchedule | null>(null);
  const [assignmentTarget, setAssignmentTarget] = useState<WorkSchedule | null>(null);
  const [summary, setSummary] = useState<AttendanceImportSummary | null>(null);
  const [scheduleView, setScheduleView] = useState<ScheduleView>("list");
  const [timetableRange, setTimetableRange] = useState<TimetableRange>("week");
  const [timetableAnchor, setTimetableAnchor] = useState(() => today());

  const result = useLoad(async () => {
    const [shiftData, holidayData, scheduleData, employeeData] = await Promise.all([
      listShifts(),
      listHolidays(),
      listSchedules(),
      listEmployees(),
    ]);
    return {
      shifts: shiftData.shifts,
      holidays: holidayData.holidays,
      schedules: scheduleData.schedules,
      employees: employeeData.employees,
    };
  }, []);

  const shifts = result.data?.shifts ?? [];
  const holidays = result.data?.holidays ?? [];
  const schedules = result.data?.schedules ?? [];
  const employees = result.data?.employees ?? [];

  const timetableDate = parseDateKey(timetableAnchor) ?? parseDateKey(today())!;
  const timetableDays = useMemo(() => {
    const anchor = parseDateKey(timetableAnchor) ?? parseDateKey(today())!;
    if (timetableRange === "week") {
      const start = startOfWeek(anchor);
      return Array.from({ length: 7 }, (_, index) => addDays(start, index));
    }
    if (timetableRange === "month") {
      const start = startOfMonth(anchor);
      return Array.from(
        { length: daysInMonth(start.getUTCFullYear(), start.getUTCMonth()) },
        (_, index) => addDays(start, index),
      );
    }
    return [];
  }, [timetableAnchor, timetableRange]);
  const timetableYearMonths = useMemo(() => {
    if (timetableRange !== "year") return [];
    const anchor = parseDateKey(timetableAnchor) ?? parseDateKey(today())!;
    const year = anchor.getUTCFullYear();
    return Array.from({ length: 12 }, (_, month) => {
      const days = Array.from(
        { length: daysInMonth(year, month) },
        (_, index) => new Date(Date.UTC(year, month, index + 1)),
      );
      return { month, days };
    });
  }, [timetableAnchor, timetableRange]);
  const timetableLabel = timetableRange === "week"
    ? `Tuần ${formatFullDay(startOfWeek(timetableDate))} – ${formatFullDay(addDays(startOfWeek(timetableDate), 6))}`
    : timetableRange === "month"
      ? `Tháng ${timetableDate.getUTCMonth() + 1}/${timetableDate.getUTCFullYear()}`
      : `Năm ${timetableDate.getUTCFullYear()}`;

  const moveTimetable = (direction: -1 | 1) => {
    const anchor = parseDateKey(timetableAnchor) ?? parseDateKey(today())!;
    if (timetableRange === "week") {
      setTimetableAnchor(dateKey(addDays(anchor, direction * 7)));
      return;
    }
    if (timetableRange === "month") {
      setTimetableAnchor(dateKey(new Date(Date.UTC(
        anchor.getUTCFullYear(),
        anchor.getUTCMonth() + direction,
        1,
      ))));
      return;
    }
    setTimetableAnchor(dateKey(new Date(Date.UTC(anchor.getUTCFullYear() + direction, 0, 1))));
  };

  useEffect(() => {
    if (!summary) return;
    const timer = window.setTimeout(() => setSummary(null), 6000);
    return () => window.clearTimeout(timer);
  }, [summary]);

  const downloadTemplate = () => void action.run(async () => {
    await downloadAttendanceTemplate(tab);
    toast.success("Đã tải file mẫu Excel.");
  });

  const handleImport = (file: File | undefined) => {
    if (!file) return;
    setSummary(null);
    void action.run(async () => {
      const data = await importAttendance(tab, file);
      setSummary(data);
      toast.success(`Đã nhập ${data.created} dòng từ ${file.name}.`);
      result.reload();
    });
  };

  const closeShiftEditor = () => {
    setCreatingShift(false);
    setEditingShift(null);
  };

  const closeScheduleEditor = () => {
    setCreatingSchedule(false);
    setEditingSchedule(null);
  };

  const removeShift = (shift: Shift) => {
    void confirm({
      title: "Xóa ca làm việc",
      message: `Bạn có chắc muốn xóa ca "${shift.name}"? Thao tác này không thể khôi phục.`,
      confirmLabel: "Xóa ca làm việc",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteShift(shift.id);
        toast.success("Đã xóa ca làm việc.");
        result.reload();
      });
    });
  };

  const removeHoliday = (holiday: Holiday) => {
    void confirm({
      title: "Xóa ngày lễ",
      message: `Bạn có chắc muốn xóa ngày lễ "${holiday.name}"? Thao tác này không thể khôi phục.`,
      confirmLabel: "Xóa ngày lễ",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteHoliday(holiday.id);
        toast.success("Đã xóa ngày lễ.");
        result.reload();
      });
    });
  };

  const removeSchedule = (schedule: WorkSchedule) => {
    void confirm({
      title: "Xóa lịch làm việc",
      message: `Bạn có chắc muốn xóa lịch "${schedule.name}"? Thao tác này không thể khôi phục.`,
      confirmLabel: "Xóa lịch làm việc",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteSchedule(schedule.id);
        toast.success("Đã xóa lịch làm việc.");
        result.reload();
      });
    });
  };

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow"><CalendarClock size={15} /> CHẤM CÔNG · LỊCH LÀM VIỆC</span>
            <h1>Chấm công</h1>
            <p className="hr-subtitle">Thiết lập ca làm việc, ngày lễ và lịch lặp cho nhân viên trong doanh nghiệp.</p>
          </div>
          <div className="hr-head-actions">
            <Button disabled={action.busy} onClick={() => result.reload()} type="button" variant="outline">
              <RefreshCw size={15} /> Làm mới
            </Button>
          </div>
        </header>

        {summary && (
          <Alert variant={summary.errors.length ? "destructive" : "success"}>
            <span>
              Nhập xong: tạo mới <strong>{summary.created}</strong>, bỏ qua <strong>{summary.skipped}</strong>, lỗi <strong>{summary.errors.length}</strong>.
            </span>
            {summary.errors.length > 0 && (
              <div className="hr-hint">
                {summary.errors.slice(0, 20).map((error) => (
                  <div key={`${error.row}-${error.message}`}>Dòng {error.row}: {error.message}</div>
                ))}
              </div>
            )}
          </Alert>
        )}
        {result.error && <Alert variant="destructive">{result.error}</Alert>}

        <input
          accept=".xlsx"
          onChange={(event) => {
            handleImport(event.target.files?.[0]);
            event.target.value = "";
          }}
          ref={fileRef}
          style={{ display: "none" }}
          type="file"
        />

        <div aria-label="Phân mục chấm công" className="hr-tabs" role="tablist">
          <button aria-current={tab === "shifts" ? "page" : undefined} className="hr-tab" onClick={() => setTab("shifts")} type="button">Ca làm việc</button>
          <button aria-current={tab === "holidays" ? "page" : undefined} className="hr-tab" onClick={() => setTab("holidays")} type="button">Ngày lễ</button>
          <button aria-current={tab === "schedules" ? "page" : undefined} className="hr-tab" onClick={() => setTab("schedules")} type="button">Lịch làm việc</button>
        </div>

        {result.loading && (
          <div className="hr-empty"><strong>Đang tải dữ liệu chấm công…</strong></div>
        )}

        {!result.loading && tab === "shifts" && (
          <>
            <div className="hr-toolbar">
              <div className="hr-toolbar-group">
                <span className="hr-toolbar-label">Danh sách ca làm việc</span>
                <span className="hr-chip">{shifts.length} ca</span>
              </div>
              <div className="hr-toolbar-group">
                <Button disabled={action.busy} onClick={downloadTemplate} type="button" variant="outline">
                  <Download size={15} /> Mẫu Excel
                </Button>
                {canManage && (
                  <>
                    <Button disabled={action.busy} onClick={() => fileRef.current?.click()} type="button" variant="outline">
                      <Upload size={15} /> Import Excel
                    </Button>
                    <Button onClick={() => { setEditingShift(null); setCreatingShift(true); }} type="button">
                      <Plus size={15} /> Thêm ca làm việc
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Tên ca</th>
                    <th>Thời gian</th>
                    <th className="hr-table-num">Tổng giờ</th>
                    <th>Trạng thái</th>
                    {canManage && <th />}
                  </tr>
                </thead>
                <tbody>
                  {shifts.map((shift) => (
                    <tr key={shift.id}>
                      <td className="hr-cell-main">{shift.name}</td>
                      <td>{shift.startTime} – {shift.endTime}</td>
                      <td className="hr-table-num">{shift.totalHours}</td>
                      <td>
                        <span className={`hr-chip ${shift.isActive ? "active" : "warn"}`}>
                          {shift.isActive ? "Đang dùng" : "Ngừng dùng"}
                        </span>
                      </td>
                      {canManage && (
                        <td>
                          <div className="hr-actions-row">
                            <button
                              aria-label={`Sửa ca ${shift.name}`}
                              className="hr-icon-btn"
                              disabled={action.busy}
                              onClick={() => setEditingShift(shift)}
                              title="Sửa ca làm việc"
                              type="button"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              aria-label={`Xóa ca ${shift.name}`}
                              className="hr-icon-btn danger"
                              disabled={action.busy}
                              onClick={() => removeShift(shift)}
                              title="Xóa ca làm việc"
                              type="button"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!shifts.length && (
                <div className="hr-empty">
                  <strong>Chưa có ca làm việc</strong>
                  <p>Thêm ca làm việc để tạo lịch và tính công cho nhân viên.</p>
                </div>
              )}
            </div>
          </>
        )}

        {!result.loading && tab === "holidays" && (
          <>
            <div className="hr-toolbar">
              <div className="hr-toolbar-group">
                <span className="hr-toolbar-label">Danh sách ngày lễ</span>
                <span className="hr-chip">{holidays.length} ngày</span>
              </div>
              <div className="hr-toolbar-group">
                <Button disabled={action.busy} onClick={downloadTemplate} type="button" variant="outline">
                  <Download size={15} /> Mẫu Excel
                </Button>
                {canManage && (
                  <>
                    <Button disabled={action.busy} onClick={() => fileRef.current?.click()} type="button" variant="outline">
                      <Upload size={15} /> Import Excel
                    </Button>
                    <Button onClick={() => setCreatingHoliday(true)} type="button">
                      <Plus size={15} /> Thêm ngày lễ
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="hr-panel">
              <h2 className="hr-panel-title">Ngày lễ trong kỳ</h2>
              <p className="hr-panel-note">Ngày lễ có tính lương được cộng vào số công; ngày lễ làm việc được chọn trong lịch làm việc.</p>
              <div className="hr-list">
                {holidays.map((holiday) => (
                  <div className="hr-list-item" key={holiday.id}>
                    <div className="hr-list-item-main">
                      <strong>{holiday.name}</strong>
                      <p>{holidayDateLabel(holiday)}</p>
                    </div>
                    <div className="hr-actions-row">
                      <span className={`hr-chip ${holiday.isPaid ? "active" : ""}`}>
                        {holiday.isPaid ? "Có tính lương" : "Không tính lương"}
                      </span>
                      {canManage && (
                        <button
                          aria-label={`Xóa ngày lễ ${holiday.name}`}
                          className="hr-icon-btn danger"
                          disabled={action.busy}
                          onClick={() => removeHoliday(holiday)}
                          title="Xóa ngày lễ"
                          type="button"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!holidays.length && (
                  <div className="hr-empty">
                    <strong>Chưa có ngày lễ</strong>
                    <p>Thêm ngày lễ để tính công và cấu hình ngày làm việc trong lịch.</p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {!result.loading && tab === "schedules" && (
          <>
            <div className="hr-toolbar">
              <div className="hr-toolbar-group">
                <span className="hr-toolbar-label">Lịch làm việc</span>
                <span className="hr-chip">{schedules.length} lịch</span>
                <div aria-label="Chế độ xem lịch" className="hr-segmented" role="group">
                  <button
                    aria-pressed={scheduleView === "list"}
                    className="hr-segmented-btn"
                    onClick={() => setScheduleView("list")}
                    type="button"
                  >
                    Danh sách
                  </button>
                  <button
                    aria-pressed={scheduleView === "timetable"}
                    className="hr-segmented-btn"
                    onClick={() => setScheduleView("timetable")}
                    type="button"
                  >
                    Thời khóa biểu
                  </button>
                </div>
              </div>
              <div className="hr-toolbar-group">
                <Button disabled={action.busy} onClick={downloadTemplate} type="button" variant="outline">
                  <Download size={15} /> Mẫu Excel
                </Button>
                {canManage && (
                  <>
                    <Button disabled={action.busy} onClick={() => fileRef.current?.click()} type="button" variant="outline">
                      <Upload size={15} /> Import Excel
                    </Button>
                    <Button onClick={() => { setEditingSchedule(null); setCreatingSchedule(true); }} type="button">
                      <Plus size={15} /> Thêm lịch làm việc
                    </Button>
                  </>
                )}
              </div>
            </div>

            {scheduleView === "list" ? (
              <div className="hr-table-wrap">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th>Tên lịch</th>
                      <th>Khoảng thời gian</th>
                      <th>Lặp lại</th>
                      <th>Ca làm việc</th>
                      <th>Nhân viên</th>
                      <th>Trạng thái</th>
                      {canManage && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {schedules.map((schedule) => (
                      <tr key={schedule.id}>
                        <td className="hr-cell-main">{schedule.name}</td>
                        <td>
                          {schedule.startDate} – {schedule.endDate ?? "∞"}
                        </td>
                        <td>
                          {scheduleRepeatLabel(schedule)}
                          {schedule.repeatCycles ? ` · ${schedule.repeatCycles} kỳ` : ""}
                        </td>
                        <td>
                          <span className="hr-chip">
                            <Clock size={13} /> {schedule.shift.name} {schedule.shift.startTime}–{schedule.shift.endTime}
                          </span>
                        </td>
                        <td>
                          <div className="hr-pill-group">
                            {schedule.employees.length
                              ? schedule.employees.map((employee) => (
                                <span className="hr-chip" key={employee.id}>{employee.fullName}</span>
                              ))
                              : <span className="hr-hint">Chưa gán</span>}
                          </div>
                        </td>
                        <td>
                          <span className={`hr-chip ${schedule.status === "ACTIVE" ? "active" : "warn"}`}>
                            {schedule.status === "ACTIVE" ? "Đang áp dụng" : "Ngừng áp dụng"}
                          </span>
                        </td>
                        {canManage && (
                          <td>
                            <div className="hr-actions-row">
                              <button
                                aria-label={`Gán nhân viên vào ${schedule.name}`}
                                className="hr-icon-btn"
                                disabled={action.busy}
                                onClick={() => setAssignmentTarget(schedule)}
                                title="Gán nhân viên"
                                type="button"
                              >
                                <Users size={15} />
                              </button>
                              <button
                                aria-label={`Sửa lịch ${schedule.name}`}
                                className="hr-icon-btn"
                                disabled={action.busy}
                                onClick={() => setEditingSchedule(schedule)}
                                title="Sửa lịch làm việc"
                                type="button"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                aria-label={`Xóa lịch ${schedule.name}`}
                                className="hr-icon-btn danger"
                                disabled={action.busy}
                                onClick={() => removeSchedule(schedule)}
                                title="Xóa lịch làm việc"
                                type="button"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!schedules.length && (
                  <div className="hr-empty">
                    <strong>Chưa có lịch làm việc</strong>
                    <p>Thêm lịch lặp theo tuần, theo tháng hoặc chỉ một lần, sau đó gán nhân viên vào lịch.</p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="hr-toolbar">
                  <div className="hr-toolbar-group">
                    <div aria-label="Khoảng thời gian" className="hr-segmented" role="group">
                      {([
                        ["week", "Tuần"],
                        ["month", "Tháng"],
                        ["year", "Năm"],
                      ] as const).map(([value, label]) => (
                        <button
                          aria-pressed={timetableRange === value}
                          className="hr-segmented-btn"
                          key={value}
                          onClick={() => setTimetableRange(value)}
                          type="button"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="hr-toolbar-group">
                    <Button
                      aria-label="Khoảng trước"
                      onClick={() => moveTimetable(-1)}
                      size="sm"
                      title="Khoảng trước"
                      type="button"
                      variant="outline"
                    >
                      <ChevronLeft size={16} />
                    </Button>
                    <span className="hr-timetable-period">{timetableLabel}</span>
                    <Button
                      onClick={() => setTimetableAnchor(today())}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Hôm nay
                    </Button>
                    <Button
                      aria-label="Khoảng sau"
                      onClick={() => moveTimetable(1)}
                      size="sm"
                      title="Khoảng sau"
                      type="button"
                      variant="outline"
                    >
                      <ChevronRight size={16} />
                    </Button>
                  </div>
                </div>

                {shifts.length ? (
                  timetableRange === "year" ? (
                    <div className="hr-timetable-year">
                      {timetableYearMonths.map(({ month, days }) => (
                        <section className="hr-timetable-month" key={month}>
                          <h3>Tháng {month + 1} / {timetableDate.getUTCFullYear()}</h3>
                          <TimetableGrid
                            compact
                            days={days}
                            holidays={holidays}
                            schedules={schedules}
                            shifts={shifts}
                          />
                        </section>
                      ))}
                    </div>
                  ) : (
                    <TimetableGrid
                      days={timetableDays}
                      holidays={holidays}
                      schedules={schedules}
                      shifts={shifts}
                    />
                  )
                ) : (
                  <div className="hr-empty">
                    <strong>Chưa có ca làm việc</strong>
                    <p>Thêm ca làm việc để hiển thị thời khóa biểu.</p>
                  </div>
                )}

                <div className="hr-timetable-note">
                  <span><i className="hr-timetable-swatch" /> Lịch làm việc</span>
                  <span><i className="hr-timetable-swatch holiday" /> Ngày lễ</span>
                  <span>Rê chuột lên từng lịch để xem nhân viên được phân.</span>
                </div>
              </>
            )}
          </>
        )}
      </div>

      <Modal onClose={closeShiftEditor} open={creatingShift || editingShift !== null} title={editingShift ? "Cập nhật ca làm việc" : "Thêm ca làm việc"}>
        {(creatingShift || editingShift) && (
          <ShiftEditor
            onClose={closeShiftEditor}
            onSaved={() => { closeShiftEditor(); result.reload(); }}
            shift={editingShift ?? undefined}
          />
        )}
      </Modal>

      <Modal onClose={() => setCreatingHoliday(false)} open={creatingHoliday} title="Thêm ngày lễ">
        {creatingHoliday && (
          <HolidayEditor
            onClose={() => setCreatingHoliday(false)}
            onSaved={() => { setCreatingHoliday(false); result.reload(); }}
          />
        )}
      </Modal>

      <Modal onClose={closeScheduleEditor} open={creatingSchedule || editingSchedule !== null} size="wide" title={editingSchedule ? "Cập nhật lịch làm việc" : "Thêm lịch làm việc"}>
        {(creatingSchedule || editingSchedule) && (
          <ScheduleEditor
            holidays={holidays}
            onClose={closeScheduleEditor}
            onSaved={() => { closeScheduleEditor(); result.reload(); }}
            schedule={editingSchedule ?? undefined}
            shifts={shifts}
          />
        )}
      </Modal>

      {assignmentTarget && (
        <AssignmentModal
          employees={employees}
          onClose={() => setAssignmentTarget(null)}
          onDone={() => { setAssignmentTarget(null); result.reload(); }}
          schedule={assignmentTarget}
        />
      )}
    </AppLayout>
  );
}

function ShiftEditor({
  shift,
  onClose,
  onSaved,
}: {
  shift?: Shift;
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useAction((message) => toast.error(message));
  const [name, setName] = useState(shift?.name ?? "");
  const [startTime, setStartTime] = useState(shift?.startTime ?? "08:00");
  const [endTime, setEndTime] = useState(shift?.endTime ?? "17:00");
  const [isActive, setIsActive] = useState(shift?.isActive ?? true);

  const save = () => void action.run(async () => {
    const payload = { name, startTime, endTime, isActive };
    if (shift) await updateShift(shift.id, payload);
    else await createShift(payload);
    toast.success(shift ? "Đã cập nhật ca làm việc." : "Đã thêm ca làm việc.");
    onSaved();
  });

  return (
    <form
      className="hr-modal-body"
      onSubmit={(event) => { event.preventDefault(); save(); }}
    >
      <div className="hr-form-grid">
        <div className="hr-field hr-field-full">
          <label htmlFor="shift-name">Tên ca</label>
          <input className="hr-input" id="shift-name" maxLength={100} onChange={(event) => setName(event.target.value)} required type="text" value={name} />
        </div>
        <div className="hr-field">
          <label htmlFor="shift-start">Giờ bắt đầu</label>
          <input
            autoComplete="off"
            className="hr-input"
            id="shift-start"
            inputMode="numeric"
            maxLength={5}
            onChange={(event) => setStartTime(event.target.value)}
            pattern="^([01]\d|2[0-3]):[0-5]\d$"
            placeholder="HH:mm"
            required
            title="Định dạng 24 giờ, ví dụ 08:00 hoặc 17:30"
            type="text"
            value={startTime}
          />
        </div>
        <div className="hr-field">
          <label htmlFor="shift-end">Giờ kết thúc</label>
          <input
            autoComplete="off"
            className="hr-input"
            id="shift-end"
            inputMode="numeric"
            maxLength={5}
            onChange={(event) => setEndTime(event.target.value)}
            pattern="^([01]\d|2[0-3]):[0-5]\d$"
            placeholder="HH:mm"
            required
            title="Định dạng 24 giờ, ví dụ 08:00 hoặc 17:30"
            type="text"
            value={endTime}
          />
          <span className="hr-hint">Dùng đồng hồ 24 giờ (00:00–23:59), không dùng AM/PM.</span>
        </div>
        <div className="hr-field">
          <label htmlFor="shift-hours">Tổng giờ làm</label>
          <input
            className="hr-input"
            id="shift-hours"
            readOnly
            type="text"
            value={calculatedShiftDuration(startTime, endTime)}
          />
          <span className="hr-hint">Tự tính từ giờ bắt đầu và kết thúc; giờ kết thúc sớm hơn được hiểu là qua nửa đêm.</span>
        </div>
        <div className="hr-field">
          <span className="hr-label">Trạng thái</span>
          <label className="hr-check" htmlFor="shift-active">
            <input checked={isActive} id="shift-active" onChange={(event) => setIsActive(event.target.checked)} type="checkbox" />
            Ca đang được sử dụng
          </label>
        </div>
      </div>
      <div className="hr-modal-footer">
        <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
        <Button disabled={action.busy} type="submit">{action.busy ? "Đang lưu…" : "Lưu ca làm việc"}</Button>
      </div>
    </form>
  );
}

function HolidayEditor({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useAction((message) => toast.error(message));
  const [name, setName] = useState("");
  const [holidayDay, setHolidayDay] = useState(today().slice(8, 10));
  const [holidayMonth, setHolidayMonth] = useState(today().slice(5, 7));
  const [isPaid, setIsPaid] = useState(true);

  const save = () => {
    const day = Number(holidayDay);
    const month = Number(holidayMonth);
    if (!Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(month) || month < 1 || month > 12) {
      toast.error("Ngày và tháng không hợp lệ.");
      return;
    }
    void action.run(async () => {
      await createHoliday({ name, month, day, isPaid });
      toast.success("Đã thêm ngày lễ.");
      onSaved();
    });
  };

  return (
    <form
      className="hr-modal-body"
      onSubmit={(event) => { event.preventDefault(); save(); }}
    >
      <div className="hr-form-grid">
        <div className="hr-field hr-field-full">
          <label htmlFor="holiday-name">Tên ngày lễ</label>
          <input className="hr-input" id="holiday-name" maxLength={150} onChange={(event) => setName(event.target.value)} required type="text" value={name} />
        </div>
        <div className="hr-field">
          <label htmlFor="holiday-day">Ngày</label>
          <input className="hr-input" id="holiday-day" max={31} min={1} onChange={(event) => setHolidayDay(event.target.value)} required type="number" value={holidayDay} />
        </div>
        <div className="hr-field">
          <label htmlFor="holiday-month">Tháng</label>
          <input className="hr-input" id="holiday-month" max={12} min={1} onChange={(event) => setHolidayMonth(event.target.value)} required type="number" value={holidayMonth} />
        </div>
        <div className="hr-field hr-field-full">
          <span className="hr-hint">Ngày lễ được lặp lại hằng năm, chỉ cần nhập ngày và tháng; không cần nhập năm.</span>
        </div>
        <div className="hr-field">
          <span className="hr-label">Tính lương</span>
          <label className="hr-check" htmlFor="holiday-paid">
            <input checked={isPaid} id="holiday-paid" onChange={(event) => setIsPaid(event.target.checked)} type="checkbox" />
            Ngày lễ được tính công
          </label>
        </div>
      </div>
      <div className="hr-modal-footer">
        <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
        <Button disabled={action.busy} type="submit">{action.busy ? "Đang lưu…" : "Lưu ngày lễ"}</Button>
      </div>
    </form>
  );
}

function ScheduleEditor({
  schedule,
  shifts,
  holidays,
  onClose,
  onSaved,
}: {
  schedule?: WorkSchedule;
  shifts: Shift[];
  holidays: Holiday[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useAction((message) => toast.error(message));
  const [name, setName] = useState(schedule?.name ?? "");
  const [startDate, setStartDate] = useState(schedule?.startDate ?? today());
  const [endDate, setEndDate] = useState(schedule?.endDate ?? "");
  const [endMode, setEndMode] = useState<"DATE" | "CYCLES" | "OPEN">(
    schedule?.repeatCycles ? "CYCLES" : schedule?.endDate ? "DATE" : "OPEN",
  );
  const [repeatUnit, setRepeatUnit] = useState<"WEEK" | "MONTH" | "ONCE">(
    schedule?.repeatUnit === "MONTH" || schedule?.repeatUnit === "DAY"
      ? "MONTH"
      : schedule?.repeatUnit === "ONCE"
        ? "ONCE"
        : "WEEK",
  );
  const [repeatCycles, setRepeatCycles] = useState(String(schedule?.repeatCycles ?? ""));
  const [weekdays, setWeekdays] = useState<number[]>(() => schedule?.weekdays ?? [1]);
  const [monthDays, setMonthDays] = useState<number[]>(() => schedule?.monthDays ?? []);
  const [workingHolidayIds, setWorkingHolidayIds] = useState<string[]>(() => schedule?.workingHolidayIds ?? []);
  const [shiftId, setShiftId] = useState(() => schedule?.shiftId ?? shifts[0]?.id ?? "");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE">(schedule?.status ?? "ACTIVE");

  const cycles = Number(repeatCycles);
  const calculatedEndDate = endDateForCycles(startDate, repeatUnit, cycles);
  const toggleWeekday = (value: number) => setWeekdays((current) =>
    current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
  );

  const toggleMonthDay = (value: number) => setMonthDays((current) =>
    current.includes(value) ? current.filter((item) => item !== value) : [...current, value].sort((a, b) => a - b),
  );

  const toggleHoliday = (id: string) => setWorkingHolidayIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
  );

  const save = () => {
    if (!name.trim()) { toast.error("Nhập tên lịch làm việc."); return; }
    if (repeatUnit !== "ONCE" && endMode === "DATE" && (!endDate || endDate < startDate)) {
      toast.error("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
      return;
    }
    if (repeatUnit !== "ONCE" && endMode === "CYCLES" && (!Number.isInteger(cycles) || cycles < 1 || cycles > 5200 || !calculatedEndDate)) {
      toast.error("Số kỳ lặp phải từ 1 đến 5.200.");
      return;
    }
    if (repeatUnit === "WEEK" && !weekdays.length) { toast.error("Chọn ít nhất một thứ trong tuần."); return; }
    if (repeatUnit === "MONTH" && !monthDays.length) { toast.error("Chọn ít nhất một ngày trong tháng."); return; }
    if (!shiftId) { toast.error("Chọn ca làm việc."); return; }

    void action.run(async () => {
      const payload = {
        name,
        startDate,
        endDate: repeatUnit === "ONCE"
          ? startDate
          : endMode === "DATE" ? endDate : null,
        repeatUnit,
        repeatCount: 1,
        repeatCycles: repeatUnit !== "ONCE" && endMode === "CYCLES" ? cycles : null,
        weekdays: repeatUnit === "WEEK" ? weekdays : [],
        monthDays: repeatUnit === "MONTH" ? monthDays : [],
        workingHolidayIds,
        shiftId,
        status,
      };
      if (schedule) await updateSchedule(schedule.id, payload);
      else await createSchedule(payload);
      toast.success(schedule ? "Đã cập nhật lịch làm việc." : "Đã tạo lịch làm việc.");
      onSaved();
    });
  };

  return (
    <form
      className="hr-modal-body"
      onSubmit={(event) => { event.preventDefault(); save(); }}
    >
      <div className="hr-form-grid">
        <div className="hr-field hr-field-full">
          <label htmlFor="schedule-name">Tên lịch làm việc</label>
          <input className="hr-input" id="schedule-name" maxLength={150} onChange={(event) => setName(event.target.value)} required type="text" value={name} />
        </div>
        <div className="hr-field">
          <label htmlFor="schedule-start">Ngày bắt đầu</label>
          <input className="hr-input" id="schedule-start" onChange={(event) => setStartDate(event.target.value)} required type="date" value={startDate} />
        </div>
        <div className="hr-field">
          <label htmlFor="schedule-unit">Lặp theo</label>
          <select
            className="hr-select"
            id="schedule-unit"
            onChange={(event) => setRepeatUnit(event.target.value as "WEEK" | "MONTH" | "ONCE")}
            value={repeatUnit}
          >
            <option value="WEEK">Hàng tuần</option>
            <option value="MONTH">Hàng tháng (theo ngày trong tháng)</option>
            <option value="ONCE">Không lặp (chỉ một ngày)</option>
          </select>
        </div>
        {repeatUnit !== "ONCE" && (
          <div className="hr-field">
            <label htmlFor="schedule-end-mode">Giới hạn lịch</label>
            <select className="hr-select" id="schedule-end-mode" onChange={(event) => setEndMode(event.target.value as "DATE" | "CYCLES" | "OPEN")} value={endMode}>
              <option value="DATE">Đến ngày kết thúc</option>
              <option value="CYCLES">Theo số kỳ lặp</option>
              <option value="OPEN">Không giới hạn</option>
            </select>
          </div>
        )}
        {repeatUnit !== "ONCE" && endMode === "DATE" && (
          <div className="hr-field">
            <label htmlFor="schedule-end">Ngày kết thúc</label>
            <input className="hr-input" id="schedule-end" min={startDate} onChange={(event) => setEndDate(event.target.value)} required type="date" value={endDate} />
          </div>
        )}
        {repeatUnit !== "ONCE" && endMode === "CYCLES" && (
          <div className="hr-field">
            <label htmlFor="schedule-cycles">{repeatUnit === "WEEK" ? "Số tuần lặp" : "Số tháng lặp"}</label>
            <input
              className="hr-input"
              id="schedule-cycles"
              max={5200}
              min={1}
              onChange={(event) => setRepeatCycles(event.target.value)}
              required
              type="number"
              value={repeatCycles}
            />
            <span className="hr-hint">Ngày kết thúc tự tính: {calculatedEndDate || "nhập ngày bắt đầu và số kỳ"}.</span>
          </div>
        )}

        {repeatUnit === "WEEK" ? (
          <div className="hr-field hr-field-full">
            <span className="hr-label">Thứ làm việc trong tuần</span>
            <div className="hr-pill-group">
              {weekdayOptions.map((option) => (
                <button
                  aria-pressed={weekdays.includes(option.value)}
                  className="hr-pill"
                  key={option.value}
                  onClick={() => toggleWeekday(option.value)}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : repeatUnit === "MONTH" ? (
          <div className="hr-field hr-field-full">
            <span className="hr-label">Ngày trong tháng</span>
            <div aria-label="Chọn ngày trong tháng" className="hr-day-grid" role="group">
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <button
                  aria-pressed={monthDays.includes(day)}
                  className="hr-pill"
                  key={day}
                  onClick={() => toggleMonthDay(day)}
                  type="button"
                >
                  {day}
                </button>
              ))}
            </div>
            <span className="hr-hint">Lịch lặp hằng tháng vào các ngày đã chọn; không cần chọn thứ.</span>
          </div>
        ) : (
          <div className="hr-field hr-field-full">
            <span className="hr-hint">Lịch chỉ áp dụng đúng ngày bắt đầu {startDate}; không lặp lại.</span>
          </div>
        )}

        <div className="hr-field hr-field-full">
          <span className="hr-label">Ngày lễ vẫn làm việc</span>
          {holidays.length ? (
            <div className="hr-form-grid">
              {holidays.map((holiday) => (
                <label className="hr-check" key={holiday.id}>
                  <input checked={workingHolidayIds.includes(holiday.id)} onChange={() => toggleHoliday(holiday.id)} type="checkbox" />
                  {holiday.name} · {holidayDateLabel(holiday)}
                </label>
              ))}
            </div>
          ) : (
            <span className="hr-hint">Chưa có ngày lễ nào được khai báo.</span>
          )}
        </div>

        <div className="hr-field">
          <label htmlFor="schedule-shift">Ca làm việc</label>
          <select className="hr-select" id="schedule-shift" onChange={(event) => setShiftId(event.target.value)} required value={shiftId}>
            <option value="">Chọn ca làm việc</option>
            {shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name} · {shift.startTime}–{shift.endTime}</option>)}
          </select>
        </div>
        <div className="hr-field">
          <label htmlFor="schedule-status">Trạng thái</label>
          <select
            className="hr-select"
            id="schedule-status"
            onChange={(event) => setStatus(event.target.value as "ACTIVE" | "INACTIVE")}
            value={status}
          >
            <option value="ACTIVE">Đang áp dụng</option>
            <option value="INACTIVE">Ngừng áp dụng</option>
          </select>
        </div>

        <div className="hr-field hr-field-full">
          <span className="hr-hint">
            {repeatUnit === "WEEK"
              ? `Lịch lặp hằng tuần vào ${weekdays.length ? weekdayLabels(weekdays) : "chưa chọn thứ"}.`
              : repeatUnit === "MONTH"
                ? `Lịch lặp hằng tháng vào ngày ${monthDays.length ? monthDays.join(", ") : "chưa chọn"}.`
                : `Lịch chỉ áp dụng đúng ngày ${startDate}, không lặp lại.`}
          </span>
        </div>
      </div>
      <div className="hr-modal-footer">
        <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
        <Button disabled={action.busy} type="submit">{action.busy ? "Đang lưu…" : "Lưu lịch làm việc"}</Button>
      </div>
    </form>
  );
}

function AssignmentModal({
  schedule,
  employees,
  onClose,
  onDone,
}: {
  schedule: WorkSchedule;
  employees: Employee[];
  onClose: () => void;
  onDone: () => void;
}) {
  const action = useAction((message) => toast.error(message));
  const [selected, setSelected] = useState<string[]>(() => schedule.employees.map((item) => item.id));

  const toggle = (id: string) => setSelected((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
  );

  const save = () => void action.run(async () => {
    await assignSchedule(schedule.id, selected);
    toast.success("Đã cập nhật nhân viên trong lịch làm việc.");
    onDone();
  });

  return (
    <Modal onClose={onClose} open size="wide" title={`Gán nhân viên · ${schedule.name}`}>
      <div className="hr-modal-body">
        <p className="hr-hint">Danh sách chọn sẽ thay thế hoàn toàn nhân viên hiện có của lịch này.</p>
        {employees.length ? (
          <div className="hr-form-grid">
            {employees.map((employee) => (
              <label className="hr-check" key={employee.id}>
                <input checked={selected.includes(employee.id)} onChange={() => toggle(employee.id)} type="checkbox" />
                {employee.fullName} · {employee.code}
              </label>
            ))}
          </div>
        ) : (
          <div className="hr-empty">
            <strong>Chưa có nhân viên</strong>
            <p>Thêm nhân viên ở trang Nhân viên trước khi gán vào lịch làm việc.</p>
          </div>
        )}
        <div className="hr-modal-footer">
          <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
          <Button disabled={action.busy} onClick={save} type="button">{action.busy ? "Đang lưu…" : "Lưu phân công"}</Button>
        </div>
      </div>
    </Modal>
  );
}
