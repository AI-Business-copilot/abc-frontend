import { apiRequest } from "@/services/api.service";

export interface Employee {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  status: "ACTIVE" | "INACTIVE";
  userId: string | null;
  createdAt: string;
}

export type EmployeeProfile = Pick<Employee, "id" | "code" | "fullName" | "phone" | "email" | "status" | "createdAt">;

export interface Shift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  totalHours: string;
  isActive: boolean;
}

export interface Holiday {
  id: string;
  name: string;
  month: number;
  day: number;
  date: string;
  isPaid: boolean;
}

/** Ngay le lap lai hang nam nen chi hien thi ngay/thang, khong hien thi nam luu. */
export function holidayDateLabel(holiday: Pick<Holiday, "month" | "day">) {
  return `${String(holiday.day).padStart(2, "0")}/${String(holiday.month).padStart(2, "0")} hằng năm`;
}

export interface ScheduleEmployee {
  id: string;
  code: string;
  fullName: string;
  email: string | null;
}

export interface WorkSchedule {
  id: string;
  name: string;
  startDate: string;
  endDate: string | null;
  repeatUnit: "DAY" | "WEEK" | "MONTH" | "ONCE";
  repeatCount: number;
  repeatCycles: number | null;
  weekdays: number[];
  monthDays: number[];
  workingHolidayIds: string[];
  shiftId: string;
  shift: Shift;
  status: "ACTIVE" | "INACTIVE";
  employees: ScheduleEmployee[];
}

export interface AttendanceWindowSettings {
  checkInOpensBeforeMinutes: number;
  checkInClosesAfterMinutes: number;
  checkOutOpensBeforeMinutes: number;
  checkOutClosesAfterMinutes: number;
}

export interface AttendanceOccurrence {
  id: string | null;
  employee: { id: string; code: string; fullName: string };
  scheduleId: string | null;
  workDate: string;
  shiftName: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  plannedMinutes: number;
  status: "SCHEDULED" | "ABSENT" | "IN_PROGRESS" | "COMPLETE";
  checkInAt: string | null;
  checkOutAt: string | null;
  actualMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  canCheckIn: boolean;
  canCheckOut: boolean;
  overlapBlocked: boolean;
  checkInPhotoUrl: string | null;
  checkOutPhotoUrl: string | null;
}

export interface PayrollSetting {
  startDayOfMonth: number;
  hasCommission: boolean;
}

export interface CommissionTier {
  name: string;
  fromAmount: string;
  ratePercent: string;
  amount: string;
  bonusType?: "FIXED" | "SALARY_PERCENT" | "EXCESS_REVENUE_PERCENT";
}

export interface SalaryTemplate {
  id: string;
  name: string;
  commissionEnabled: boolean;
  commissionType: "PERSONAL_REVENUE" | "GROSS_PROFIT" | "STORE_REVENUE" | null;
  revenueMode: "TOTAL" | "TIER" | "ABOVE_MIN" | null;
  minRevenue: string | null;
  commissionTiers: CommissionTier[];
  note: string | null;
}

export interface Allowance {
  id: string;
  name: string;
  amountType: "AMOUNT" | "PERCENT";
  amount: string;
  applyMode: "FIXED" | "PER_DAY";
  isActive: boolean;
}

export interface Deduction {
  id: string;
  name: string;
  amountType: "AMOUNT" | "PERCENT";
  amount: string;
  reasonType: "LATE" | "EARLY" | "FIXED";
  conditionType: "ONCE" | "PER_MINUTES";
  intervalMinutes: number | null;
  isActive: boolean;
}

export interface EmployeeSalary {
  id: string;
  paymentType: "FIXED" | "HOURLY" | "DAILY" | "SHIFT";
  rate: string;
  templateId: string | null;
  allowanceIds: string[];
  deductionIds: string[];
  effectiveFrom: string;
  note: string | null;
}

export interface SalarySetupItem {
  employee: { id: string; code: string; fullName: string; email: string | null; status: string };
  configured: boolean;
  salary: EmployeeSalary | null;
}

export interface PayrollRow {
  employee: { id: string; code: string; fullName: string; email: string | null };
  configured: boolean;
  paymentType: string | null;
  rate: string | null;
  workDays: number;
  workHours: string;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  paidDays: number;
  baseSalary: string;
  allowance: string;
  commission: string;
  deduction: string;
  gross: string;
  paid: string;
  shortfall: string;
  debt: string;
  salesRevenue: string;
  salesProfit: string;
  orderCount: number;
}

function asQuery(params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const result = search.toString();
  return result ? `?${result}` : "";
}

// Nhan vien
export const listEmployees = (search = "", status = "") =>
  apiRequest<{ employees: Employee[] }>(`/hr/employees${asQuery({ search, status })}`);
export const getMyEmployeeProfile = () =>
  apiRequest<{ employee: EmployeeProfile }>("/hr/employees/me");
export const syncEmployees = () =>
  apiRequest<{ created: number; employees: Employee[] }>("/hr/employees/sync-members", { method: "POST" });
export const createEmployee = (data: Partial<Employee>) =>
  apiRequest<{ employee: Employee }>("/hr/employees", { method: "POST", body: JSON.stringify(data) });
export const updateEmployee = (id: string, data: Partial<Employee>) =>
  apiRequest<{ employee: Employee }>(`/hr/employees/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteEmployee = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/employees/${id}`, { method: "DELETE" });
export async function downloadEmployeeTemplate() {
  const response = await fetchWithAuth("/hr/employees/import-template");
  return downloadWorkbook(response, "hr-employee-template.xlsx");
}
export const importEmployees = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ created: number; skipped: number; errors: Array<{ row: number; message: string }>; employees: Employee[] }>(
    "/hr/employees/import", { method: "POST", body: form },
  );
};

// Cham cong
export const listShifts = () => apiRequest<{ shifts: Shift[] }>("/hr/shifts");
export type ShiftInput = Pick<Shift, "name" | "startTime" | "endTime" | "isActive">;
export const createShift = (data: ShiftInput) =>
  apiRequest<{ shift: Shift }>("/hr/shifts", { method: "POST", body: JSON.stringify(data) });
export const updateShift = (id: string, data: Partial<ShiftInput>) =>
  apiRequest<{ shift: Shift }>(`/hr/shifts/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteShift = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/shifts/${id}`, { method: "DELETE" });
export const listHolidays = () => apiRequest<{ holidays: Holiday[] }>("/hr/holidays");
export const createHoliday = (data: { name: string; month: number; day: number; isPaid?: boolean }) =>
  apiRequest<{ holiday: Holiday }>("/hr/holidays", { method: "POST", body: JSON.stringify(data) });
export const deleteHoliday = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/holidays/${id}`, { method: "DELETE" });
export const listSchedules = () => apiRequest<{ schedules: WorkSchedule[] }>("/hr/schedules");
export const createSchedule = (data: Record<string, unknown>) =>
  apiRequest<{ schedule: WorkSchedule }>("/hr/schedules", { method: "POST", body: JSON.stringify(data) });
export const updateSchedule = (id: string, data: Record<string, unknown>) =>
  apiRequest<{ schedule: WorkSchedule }>(`/hr/schedules/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const assignSchedule = (id: string, employeeIds: string[]) =>
  apiRequest<{ schedule: WorkSchedule }>(`/hr/schedules/${id}/assignments`, { method: "POST", body: JSON.stringify({ employeeIds }) });
export const deleteSchedule = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/schedules/${id}`, { method: "DELETE" });

export type AttendanceImportKind = "shifts" | "holidays" | "schedules";
export interface AttendanceImportSummary {
  created: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
}
export async function downloadAttendanceTemplate(kind: AttendanceImportKind) {
  const response = await fetchWithAuth(`/hr/attendance/import-template/${kind}`);
  return downloadWorkbook(response, `hr-attendance-${kind}-template.xlsx`);
}
export const importAttendance = async (kind: AttendanceImportKind, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<AttendanceImportSummary>(
    `/hr/attendance/import/${kind}`, { method: "POST", body: form },
  );
};
export const getAttendanceSettings = () =>
  apiRequest<{ settings: AttendanceWindowSettings }>("/hr/attendance/settings");
export const saveAttendanceSettings = (settings: AttendanceWindowSettings) =>
  apiRequest<{ settings: AttendanceWindowSettings; updatedAt: string }>("/hr/attendance/settings", {
    method: "PUT", body: JSON.stringify(settings),
  });
export const myAttendance = (from = "", to = "") =>
  apiRequest<{ employee: { id: string; code: string; fullName: string }; period: { from: string; to: string }; occurrences: AttendanceOccurrence[] }>(
    `/hr/attendance/me${asQuery({ from, to })}`,
  );
export const attendanceRecords = (from = "", to = "") =>
  apiRequest<{ period: { from: string; to: string }; occurrences: AttendanceOccurrence[] }>(
    `/hr/attendance/records${asQuery({ from, to })}`,
  );
export const checkIn = (scheduleId: string, workDate: string, photo: Blob) => {
  const form = new FormData();
  form.append("scheduleId", scheduleId);
  form.append("workDate", workDate);
  form.append("photo", photo, "check-in.jpg");
  return apiRequest<{ record: { id: string; checkInAt: string } }>("/hr/attendance/me/check-in", {
    method: "POST", body: form,
  });
};
export const checkOut = (recordId: string, photo: Blob) => {
  const form = new FormData();
  form.append("photo", photo, "check-out.jpg");
  return apiRequest<{ record: { id: string; checkOutAt: string } }>(`/hr/attendance/me/${recordId}/check-out`, {
    method: "POST", body: form,
  });
};

// Cai dat luong
export const getPayrollSetting = () =>
  apiRequest<{ setting: PayrollSetting }>("/hr/payroll-settings");
export const savePayrollSetting = (data: PayrollSetting) =>
  apiRequest<{ setting: PayrollSetting }>("/hr/payroll-settings", { method: "PUT", body: JSON.stringify(data) });
export const listSalaryTemplates = () => apiRequest<{ templates: SalaryTemplate[] }>("/hr/salary-templates");
export const createSalaryTemplate = (data: Record<string, unknown>) =>
  apiRequest<{ template: SalaryTemplate }>("/hr/salary-templates", { method: "POST", body: JSON.stringify(data) });
export const updateSalaryTemplate = (id: string, data: Record<string, unknown>) =>
  apiRequest<{ template: SalaryTemplate }>(`/hr/salary-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteSalaryTemplate = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/salary-templates/${id}`, { method: "DELETE" });
export const importCommissionTiers = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ tiers: CommissionTier[]; errors: Array<{ row: number; message: string }> }>(
    "/hr/salary-templates/import-commissions", { method: "POST", body: form },
  );
};
export async function downloadCommissionTemplate() {
  const response = await fetchWithAuth("/hr/salary-templates/commission-template");
  return downloadWorkbook(response, "hr-commission-template.xlsx");
}
export const listEmployeeSalaries = () => apiRequest<{
  items: SalarySetupItem[]; templates: SalaryTemplate[]; allowances: Allowance[]; deductions: Deduction[];
}>("/hr/employee-salaries");
export const saveEmployeeSalary = (employeeId: string, data: Record<string, unknown>) =>
  apiRequest<{ salary: EmployeeSalary }>(`/hr/employee-salaries/${employeeId}`, { method: "PUT", body: JSON.stringify(data) });
export const deleteEmployeeSalary = (employeeId: string) =>
  apiRequest<{ ok: boolean }>(`/hr/employee-salaries/${employeeId}`, { method: "DELETE" });
export const listAllowances = () => apiRequest<{ allowances: Allowance[] }>("/hr/allowances");
export const createAllowance = (data: Record<string, unknown>) =>
  apiRequest<{ allowance: Allowance }>("/hr/allowances", { method: "POST", body: JSON.stringify(data) });
export const updateAllowance = (id: string, data: Record<string, unknown>) =>
  apiRequest<{ allowance: Allowance }>(`/hr/allowances/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteAllowance = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/allowances/${id}`, { method: "DELETE" });
export const listDeductions = () => apiRequest<{ deductions: Deduction[] }>("/hr/deductions");
export const createDeduction = (data: Record<string, unknown>) =>
  apiRequest<{ deduction: Deduction }>("/hr/deductions", { method: "POST", body: JSON.stringify(data) });
export const updateDeduction = (id: string, data: Record<string, unknown>) =>
  apiRequest<{ deduction: Deduction }>(`/hr/deductions/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteDeduction = (id: string) =>
  apiRequest<{ ok: boolean }>(`/hr/deductions/${id}`, { method: "DELETE" });

export type PolicyImportResult = {
  created: number;
  updated: number;
  errors: Array<{ row: number; message: string }>;
};

export const importAllowances = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<PolicyImportResult>("/hr/allowances/import", { method: "POST", body: form });
};

export async function downloadAllowanceTemplate() {
  const response = await fetchWithAuth("/hr/allowances/template");
  return downloadWorkbook(response, "hr-allowance-template.xlsx");
}

export const importDeductions = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<PolicyImportResult>("/hr/deductions/import", { method: "POST", body: form });
};

export async function downloadDeductionTemplate() {
  const response = await fetchWithAuth("/hr/deductions/template");
  return downloadWorkbook(response, "hr-deduction-template.xlsx");
}

// Tong hop luong
export const payrollSummary = (from = "", to = "") =>
  apiRequest<{
    period: { from: string; to: string };
    items: PayrollRow[];
    totals: { gross: string; paid: string; shortfall: string; debt: string };
  }>(`/hr/payroll/summary${asQuery({ from, to })}`);
export const salesHistory = (employeeId: string, from = "", to = "") =>
  apiRequest<{
    orders: Array<{ id: string; code: string; createdAt: string | null; revenue: string; profit: string }>;
    totalRevenue: string; totalProfit: string; period: { from: string; to: string };
  }>(`/hr/payroll/sales-history${asQuery({ employeeId, from, to })}`);
export const deductionHistory = (employeeId: string, from = "", to = "") =>
  apiRequest<{
    events: Array<{ id: string; happenedAt: string; reasonType: string; name: string; amount: string; minutes: number | null; note: string | null }>;
    total: string; period: { from: string; to: string };
  }>(`/hr/payroll/deduction-history${asQuery({ employeeId, from, to })}`);
export const listPayments = (employeeId = "") =>
  apiRequest<{ payments: Array<{ id: string; employeeId: string; employeeName: string; employeeCode: string; amount: string; paidAt: string; note: string | null }> }>(
    `/hr/payroll/payments${asQuery({ employeeId })}`,
  );
export const recordPayment = (data: { employeeId: string; amount: string; paidAt: string; note?: string }) =>
  apiRequest<{ payment: { id: string; amount: string; paidAt: string } }>("/hr/payroll/payments", {
    method: "POST", body: JSON.stringify(data),
  });
export const listDebts = (employeeId = "") =>
  apiRequest<{
    balance: string;
    entries: Array<{ id: string; employeeId: string; employeeName: string; employeeCode: string; amount: string; direction: string; category: string; note: string | null; createdAt: string }>;
  }>(`/hr/payroll/debts${asQuery({ employeeId })}`);
export const recordDebt = (data: { employeeId: string; amount: string; direction: "INCREASE" | "DECREASE"; category: string; note?: string }) =>
  apiRequest<{ entry: { id: string; amount: string; direction: string } }>("/hr/payroll/debts", {
    method: "POST", body: JSON.stringify(data),
  });
export const recordDeductionEvent = (data: {
  employeeId: string; deductionId?: string; reasonType: string; amount?: string; minutes?: number; happenedAt: string; note?: string;
}) => apiRequest<{ event: { id: string; amount: string; reasonType: string } }>("/hr/payroll/deduction-events", {
  method: "POST", body: JSON.stringify(data),
});

async function fetchWithAuth(path: string) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.auth.getSession();
  const headers = new Headers();
  if (data.session?.access_token) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, "") || "http://localhost:5000/api";
  return fetch(`${base}${path}`, { headers });
}

async function downloadWorkbook(response: Response, name: string) {
  if (!response.ok) throw new Error("Khong tai duoc file mau Excel.");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
