import "@/styles/hr.css";

import { useMemo, useState } from "react";
import { toast } from "react-toastify";

import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { date, money, today, useAction, useLoad } from "@/pages/purchases/shared";
import {
  deductionHistory,
  listDebts,
  listDeductions,
  listEmployees,
  payrollSummary,
  recordDebt,
  recordDeductionEvent,
  recordPayment,
  salesHistory,
  type PayrollRow,
} from "@/services/hr.service";

type ReasonType = "LATE" | "EARLY" | "FIXED";
type DebtDirection = "INCREASE" | "DECREASE";

interface SummaryData {
  period: { from: string; to: string };
  items: PayrollRow[];
  totals: { gross: string; paid: string; shortfall: string; debt: string };
}

interface DeductionEventForm {
  deductionId: string;
  reasonType: ReasonType;
  amount: string;
  minutes: string;
  happenedAt: string;
  note: string;
}

interface PaymentForm {
  employeeId: string;
  amount: string;
  paidAt: string;
  note: string;
}

interface DebtForm {
  amount: string;
  direction: DebtDirection;
  category: string;
  note: string;
}

type SalesData = Awaited<ReturnType<typeof salesHistory>>;
type DeductionData = Awaited<ReturnType<typeof deductionHistory>>;
type DebtsData = Awaited<ReturnType<typeof listDebts>>;

const emptyEventForm = (): DeductionEventForm => ({
  deductionId: "",
  reasonType: "FIXED",
  amount: "",
  minutes: "",
  happenedAt: today(),
  note: "",
});

const emptyPaymentForm = (employeeId = ""): PaymentForm => ({
  employeeId,
  amount: "",
  paidAt: today(),
  note: "",
});

const emptyDebtForm: DebtForm = { amount: "", direction: "INCREASE", category: "Lương", note: "" };

const paymentTypeLabels: Record<string, string> = {
  FIXED: "Cố định",
  HOURLY: "Theo giờ",
  DAILY: "Theo ngày",
  SHIFT: "Theo ca",
};

const reasonLabels: Record<ReasonType, string> = {
  LATE: "Đi muộn",
  EARLY: "Về sớm",
  FIXED: "Cố định",
};

// Ky mac dinh la thang hien tai tinh theo ngay cua he thong.
const currentMonthStart = () => `${today().slice(0, 7)}-01`;

function emptySummary(from: string, to: string): SummaryData {
  return {
    period: { from, to },
    items: [],
    totals: { gross: "0.00", paid: "0.00", shortfall: "0.00", debt: "0.00" },
  };
}

// Backend chi nhap so tien lon hon 0 va toi da 2 chu so thap phan.
function validMoney(value: string, label: string): string {
  const raw = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) {
    throw new Error(`${label} phải là số lớn hơn 0, tối đa 2 chữ số thập phân.`);
  }
  return raw;
}

export function PayrollPage() {
  const { can } = usePermissions();
  const canRead = can("payroll.read");
  const canManage = can("payroll.manage");
  const action = useAction((message) => toast.error(message));

  const [from, setFrom] = useState(currentMonthStart);
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState("");

  const summary = useLoad<SummaryData>(
    async () => canRead ? payrollSummary(from, to) : emptySummary(from, to),
    [from, to, canRead],
  );
  const employees = useLoad(() => listEmployees(), []);
  const deductionConfigs = useLoad(() => listDeductions(), []);

  const [salesRow, setSalesRow] = useState<PayrollRow | null>(null);
  const [salesData, setSalesData] = useState<SalesData | null>(null);
  const [deductionRow, setDeductionRow] = useState<PayrollRow | null>(null);
  const [deductionData, setDeductionData] = useState<DeductionData | null>(null);
  const [eventForm, setEventForm] = useState<DeductionEventForm>(emptyEventForm);
  const [paymentRow, setPaymentRow] = useState<PayrollRow | null>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentForm>(emptyPaymentForm);
  const [debtRow, setDebtRow] = useState<PayrollRow | null>(null);
  const [debtData, setDebtData] = useState<DebtsData | null>(null);
  const [debtForm, setDebtForm] = useState<DebtForm>(emptyDebtForm);

  const changeRange = (kind: "from" | "to", value: string) => {
    if (kind === "from") setFrom(value);
    else setTo(value);
  };

  const openSales = (row: PayrollRow) => {
    setSalesRow(row);
    setSalesData(null);
    void action.run(async () => { setSalesData(await salesHistory(row.employee.id, from, to)); });
  };

  const openDeductions = (row: PayrollRow) => {
    setDeductionRow(row);
    setDeductionData(null);
    setEventForm(emptyEventForm());
    void action.run(async () => { setDeductionData(await deductionHistory(row.employee.id, from, to)); });
  };

  const openPayment = (row: PayrollRow) => {
    setPaymentRow(row);
    setPaymentForm(emptyPaymentForm(row.employee.id));
  };

  const openDebts = (row: PayrollRow) => {
    setDebtRow(row);
    setDebtData(null);
    setDebtForm({ ...emptyDebtForm });
    void action.run(async () => { setDebtData(await listDebts(row.employee.id)); });
  };

  const saveDeductionEvent = () => action.run(async () => {
    if (!canManage || !deductionRow) return;
    const happenedAt = eventForm.happenedAt;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(happenedAt)) throw new Error("Chọn ngày vi phạm.");
    const payload: Parameters<typeof recordDeductionEvent>[0] = {
      employeeId: deductionRow.employee.id,
      reasonType: eventForm.reasonType,
      happenedAt,
    };
    if (eventForm.deductionId) payload.deductionId = eventForm.deductionId;
    if (eventForm.amount.trim()) payload.amount = validMoney(eventForm.amount, "Số tiền trừ");
    else if (!eventForm.deductionId) throw new Error("Nhập số tiền trừ hoặc chọn mẫu giảm trừ.");
    if (eventForm.minutes.trim()) {
      const minutes = Number(eventForm.minutes);
      if (!Number.isInteger(minutes) || minutes < 0) throw new Error("Số phút phải là số nguyên không âm.");
      payload.minutes = minutes;
    }
    if (eventForm.note.trim()) payload.note = eventForm.note.trim();
    await recordDeductionEvent(payload);
    toast.success("Đã ghi nhận vi phạm.");
    setEventForm(emptyEventForm());
    setDeductionData(await deductionHistory(deductionRow.employee.id, from, to));
    summary.reload();
  });

  const savePayment = () => action.run(async () => {
    if (!canManage) return;
    if (!paymentForm.employeeId) throw new Error("Chọn nhân viên nhận tiền.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentForm.paidAt)) throw new Error("Chọn ngày trả lương.");
    await recordPayment({
      employeeId: paymentForm.employeeId,
      amount: validMoney(paymentForm.amount, "Số tiền trả lương"),
      paidAt: paymentForm.paidAt,
      note: paymentForm.note.trim() || undefined,
    });
    toast.success("Đã ghi nhận thanh toán lương.");
    setPaymentRow(null);
    summary.reload();
  });

  const saveDebt = () => action.run(async () => {
    if (!canManage || !debtRow) return;
    const category = debtForm.category.trim();
    if (!category) throw new Error("Nhập loại công nợ.");
    await recordDebt({
      employeeId: debtRow.employee.id,
      amount: validMoney(debtForm.amount, "Số tiền công nợ"),
      direction: debtForm.direction,
      category,
      note: debtForm.note.trim() || undefined,
    });
    toast.success("Đã ghi nhận công nợ.");
    setDebtForm({ ...emptyDebtForm });
    setDebtData(await listDebts(debtRow.employee.id));
    summary.reload();
  });

  const totals = summary.data?.totals;
  const needle = search.trim().toLocaleLowerCase("vi");
  const rows = useMemo(() => (summary.data?.items ?? []).filter((row) => {
    const searchable = `${row.employee.fullName} ${row.employee.code} ${row.employee.email ?? ""}`.toLocaleLowerCase("vi");
    return searchable.includes(needle);
  }), [summary.data?.items, needle]);
  const error = action.error || summary.error || employees.error || deductionConfigs.error;

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow">NHÂN SỰ · TỔNG HỢP LƯƠNG</span>
            <h1>Tính lương &amp; công nợ</h1>
            <p className="hr-subtitle">Xem lương gộp, đã trả, phần còn thiếu và công nợ của từng nhân viên theo kỳ. Ghi nhận thanh toán, vi phạm và công nợ ngay trên bảng tổng hợp.</p>
          </div>
        </header>

        {!canRead && <Alert variant="destructive">Bạn không có quyền xem bảng lương. Vui lòng liên hệ quản lý.</Alert>}
        {canRead && !canManage && <Alert>Bạn có quyen xem lương và lịch sử, nhưng không thể ghi nhận thanh toán, vi phạm hoặc công nợ.</Alert>}
        {error && <Alert variant="destructive">{error}</Alert>}

        <section className="hr-panel">
          <h2 className="hr-panel-title">Kỳ tính lương</h2>
          <p className="hr-panel-note">Mặc định là tháng hiện tại. Có thể chọn khoảng ngày bất kỳ để đối chiếu lịch sử.</p>
          <div className="hr-toolbar">
            <div className="hr-actions-row">
              <input aria-label="Từ ngày" className="hr-input" disabled={action.busy} onChange={(event) => changeRange("from", event.target.value)} type="date" value={from} />
              <input aria-label="Đến ngày" className="hr-input" disabled={action.busy} onChange={(event) => changeRange("to", event.target.value)} type="date" value={to} />
              <Button disabled={action.busy} onClick={() => summary.reload()} type="button" variant="outline">Tải lại</Button>
            </div>
            <input className="hr-search" onChange={(event) => setSearch(event.target.value)} placeholder="Tìm nhân viên…" type="search" value={search} />
          </div>
        </section>

        {canRead && (
          <div className="hr-stats">
            <div className="hr-stat"><span className="hr-stat-label">Tổng lương gộp</span><strong className="hr-stat-value positive">{money(totals?.gross ?? "0")}</strong></div>
            <div className="hr-stat"><span className="hr-stat-label">Đã thanh toán</span><strong className="hr-stat-value positive">{money(totals?.paid ?? "0")}</strong></div>
            <div className="hr-stat"><span className="hr-stat-label">Còn thiếu</span><strong className="hr-stat-value negative">{money(totals?.shortfall ?? "0")}</strong></div>
            <div className="hr-stat"><span className="hr-stat-label">Công nợ</span><strong className="hr-stat-value negative">{money(totals?.debt ?? "0")}</strong></div>
          </div>
        )}

        {canRead && (
          <section className="hr-panel">
            <h2 className="hr-panel-title">Bảng tổng hợp nhân viên</h2>
            <p className="hr-panel-note">Kỳ {summary.data?.period.from ?? from} – {summary.data?.period.to ?? to}. Lương gộp đã gồm phụ cấp, hoa hồng và trừ các khoản vi phạm.</p>

            {summary.loading ? (
              <div className="hr-empty"><strong>Đang tải bảng lương…</strong></div>
            ) : rows.length ? (
              <div className="hr-table-wrap">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th>Nhân viên</th>
                      <th>Hình thức</th>
                      <th>Công</th>
                      <th className="hr-table-num">Lương cơ bản</th>
                      <th className="hr-table-num">Phụ cấp</th>
                      <th className="hr-table-num">Hoa hồng</th>
                      <th className="hr-table-num">Giảm trừ</th>
                      <th className="hr-table-num">Lương gộp</th>
                      <th className="hr-table-num">Đã trả</th>
                      <th className="hr-table-num">Còn thiếu</th>
                      <th className="hr-table-num">Công nợ</th>
                      <th className="hr-table-num">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.employee.id}>
                        <td className="hr-cell-main">
                          {row.employee.fullName}
                          <span className="hr-cell-sub">{row.employee.code} · {row.employee.email ?? "—"}</span>
                        </td>
                        <td><span className={`hr-chip ${row.configured ? "" : "warn"}`}>{row.configured ? paymentTypeLabels[row.paymentType ?? ""] ?? row.paymentType : "Chưa thiết lập"}</span></td>
                        <td>
                          {row.workDays} ca / {row.workHours} giờ
                          <span className="hr-cell-sub">Đi trễ {row.lateMinutes} phút · về sớm {row.earlyLeaveMinutes} phút</span>
                        </td>
                        <td className="hr-table-num">{money(row.baseSalary)}</td>
                        <td className="hr-table-num">{money(row.allowance)}</td>
                        <td className="hr-table-num">{money(row.commission)}</td>
                        <td className="hr-table-num">{money(row.deduction)}</td>
                        <td className="hr-table-num">{money(row.gross)}</td>
                        <td className="hr-table-num">{money(row.paid)}</td>
                        <td className="hr-table-num">{money(row.shortfall)}</td>
                        <td className="hr-table-num">{money(row.debt)}</td>
                        <td>
                          <div className="hr-actions-row">
                            <Button disabled={action.busy} onClick={() => openSales(row)} size="sm" type="button" variant="outline">Lịch sử bán</Button>
                            {canManage && (
                              <>
                                <Button disabled={action.busy} onClick={() => openDeductions(row)} size="sm" type="button" variant="outline">Vi phạm</Button>
                                <Button disabled={action.busy} onClick={() => openPayment(row)} size="sm" type="button" variant="outline">Thanh toán</Button>
                                <Button disabled={action.busy} onClick={() => openDebts(row)} size="sm" type="button" variant="outline">Công nợ</Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="hr-empty">
                <strong>Không có dữ liệu lương</strong>
                <p>{search ? "Thử đổi từ khóa tìm kiếm." : "Chưa có nhân viên đang làm việc trong kỳ này."}</p>
              </div>
            )}
          </section>
        )}
      </div>

      <Modal
        open={salesRow !== null}
        onClose={() => { setSalesRow(null); setSalesData(null); }}
        size="wide"
        title={`Lịch sử bán · ${salesRow?.employee.fullName ?? ""}`}
      >
        <div className="hr-modal-body">
          {!salesData && <div className="hr-empty"><strong>Đang tải lịch sử bán…</strong></div>}
          {salesData && (
            <>
              <div className="hr-detail-grid">
                <div className="hr-detail-item"><span>Doanh thu thuần</span><strong>{money(salesData.totalRevenue)}</strong></div>
                <div className="hr-detail-item"><span>Lợi nhuận gộp</span><strong>{money(salesData.totalProfit)}</strong></div>
                <div className="hr-detail-item"><span>Số đơn hoàn tất</span><strong>{salesData.orders.length}</strong></div>
                <div className="hr-detail-item"><span>Kỳ đối chiếu</span><strong>{salesData.period.from} – {salesData.period.to}</strong></div>
              </div>
              <div className="hr-divider" />
              {salesData.orders.length ? (
                <div className="hr-list">
                  {salesData.orders.map((order) => (
                    <div className="hr-list-item" key={order.id}>
                      <div className="hr-list-item-main">
                        <strong>{order.code}</strong>
                        <p>{date(order.createdAt)}</p>
                      </div>
                      <div className="hr-detail-item"><span>Doanh thu</span><strong>{money(order.revenue)}</strong></div>
                      <div className="hr-detail-item"><span>Lợi nhuận</span><strong>{money(order.profit)}</strong></div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="hr-empty"><strong>Không có đơn hàng</strong><p>Nhân viên chưa có đơn hoàn tất trong kỳ này.</p></div>
              )}
            </>
          )}
          <div className="hr-modal-footer">
            <Button onClick={() => { setSalesRow(null); setSalesData(null); }} type="button" variant="outline">Đóng</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deductionRow !== null}
        onClose={() => { setDeductionRow(null); setDeductionData(null); }}
        size="wide"
        title={`Vi phạm · ${deductionRow?.employee.fullName ?? ""}`}
      >
        <div className="hr-modal-body">
          <div className="hr-detail-grid">
            <div className="hr-detail-item"><span>Tổng tiền trừ trong kỳ</span><strong>{money(deductionData?.total ?? "0")}</strong></div>
            <div className="hr-detail-item"><span>Số lần ghi nhận</span><strong>{deductionData?.events.length ?? 0}</strong></div>
          </div>
          {deductionData?.events.length ? (
            <div className="hr-list">
              {deductionData.events.map((event) => (
                <div className="hr-list-item" key={event.id}>
                  <div className="hr-list-item-main">
                    <strong>{event.name} · {reasonLabels[event.reasonType as ReasonType] ?? event.reasonType} · {money(event.amount)}</strong>
                    <p>{date(event.happenedAt)}{event.minutes !== null ? ` · ${event.minutes} phút` : ""}{event.note ? ` · ${event.note}` : ""}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="hr-empty"><strong>Chưa có vi phạm</strong><p>Không có sự kiện giảm trừ nào trong kỳ này.</p></div>
          )}

          {canManage && (
            <>
              <div className="hr-divider" />
              <h3 className="hr-panel-title">Ghi nhận vi phạm</h3>
              <p className="hr-panel-note">Chọn mẫu giảm trừ để dùng giá trị cấu hình, hoặc nhập số tiền trừ trực tiếp.</p>
              <div className="hr-form-grid">
                <div className="hr-field hr-field-full">
                  <label htmlFor="hr-event-deduction">Mẫu giảm trừ</label>
                  <select
                    className="hr-select"
                    id="hr-event-deduction"
                    onChange={(selectEvent) => {
                      const selectedId = selectEvent.target.value;
                      const config = deductionConfigs.data?.deductions.find((item) => item.id === selectedId);
                      setEventForm({ ...eventForm, deductionId: selectedId, reasonType: config?.reasonType ?? eventForm.reasonType });
                    }}
                    value={eventForm.deductionId}
                  >
                    <option value="">Không dùng mẫu</option>
                    {(deductionConfigs.data?.deductions ?? []).map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
                <div className="hr-field">
                  <label htmlFor="hr-event-reason">Loại vi phạm</label>
                  <select className="hr-select" id="hr-event-reason" onChange={(changeEvent) => setEventForm({ ...eventForm, reasonType: changeEvent.target.value as ReasonType })} value={eventForm.reasonType}>
                    <option value="LATE">Đi muộn</option>
                    <option value="EARLY">Về sớm</option>
                    <option value="FIXED">Cố định</option>
                  </select>
                </div>
                <div className="hr-field">
                  <label htmlFor="hr-event-amount">Số tiền trừ</label>
                  <input className="hr-input" id="hr-event-amount" inputMode="decimal" onChange={(inputEvent) => setEventForm({ ...eventForm, amount: inputEvent.target.value })} placeholder={eventForm.deductionId ? "Để trống để dùng mẫu" : "50000.00"} value={eventForm.amount} />
                </div>
                <div className="hr-field">
                  <label htmlFor="hr-event-minutes">Số phút (nếu có)</label>
                  <input className="hr-input" id="hr-event-minutes" inputMode="numeric" onChange={(inputEvent) => setEventForm({ ...eventForm, minutes: inputEvent.target.value })} value={eventForm.minutes} />
                </div>
                <div className="hr-field">
                  <label htmlFor="hr-event-date">Ngày vi phạm</label>
                  <input className="hr-input" id="hr-event-date" onChange={(inputEvent) => setEventForm({ ...eventForm, happenedAt: inputEvent.target.value })} type="date" value={eventForm.happenedAt} />
                </div>
                <div className="hr-field hr-field-full">
                  <label htmlFor="hr-event-note">Ghi chú</label>
                  <textarea className="hr-textarea" id="hr-event-note" maxLength={1000} onChange={(inputEvent) => setEventForm({ ...eventForm, note: inputEvent.target.value })} value={eventForm.note} />
                </div>
              </div>
              <div className="hr-modal-footer">
                <Button disabled={action.busy} onClick={() => void saveDeductionEvent()} type="button">{action.busy ? "Đang lưu…" : "Ghi nhận"}</Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal
        open={paymentRow !== null}
        onClose={() => setPaymentRow(null)}
        size="wide"
        title={`Thanh toán lương · ${paymentRow?.employee.fullName ?? ""}`}
      >
        <div className="hr-modal-body">
          <p className="hr-panel-note">Tiền trả được cộng vào cột “Đã trả” của nhân viên trong kỳ đang xem.</p>
          <div className="hr-form-grid">
            <div className="hr-field hr-field-full">
              <label htmlFor="hr-payment-employee">Nhân viên</label>
              <select className="hr-select" id="hr-payment-employee" onChange={(selectEvent) => setPaymentForm({ ...paymentForm, employeeId: selectEvent.target.value })} value={paymentForm.employeeId}>
                {(employees.data?.employees ?? []).map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.code} · {employee.fullName}</option>
                ))}
              </select>
            </div>
            <div className="hr-field">
              <label htmlFor="hr-payment-amount">Số tiền trả</label>
              <input className="hr-input" id="hr-payment-amount" inputMode="decimal" onChange={(inputEvent) => setPaymentForm({ ...paymentForm, amount: inputEvent.target.value })} value={paymentForm.amount} />
            </div>
            <div className="hr-field">
              <label htmlFor="hr-payment-date">Ngày trả</label>
              <input className="hr-input" id="hr-payment-date" onChange={(inputEvent) => setPaymentForm({ ...paymentForm, paidAt: inputEvent.target.value })} type="date" value={paymentForm.paidAt} />
            </div>
            <div className="hr-field hr-field-full">
              <label htmlFor="hr-payment-note">Ghi chú</label>
              <textarea className="hr-textarea" id="hr-payment-note" maxLength={1000} onChange={(inputEvent) => setPaymentForm({ ...paymentForm, note: inputEvent.target.value })} value={paymentForm.note} />
            </div>
          </div>
          <div className="hr-modal-footer">
            <Button onClick={() => setPaymentRow(null)} type="button" variant="outline">Hủy</Button>
            <Button disabled={action.busy} onClick={() => void savePayment()} type="button">{action.busy ? "Đang lưu…" : "Ghi nhận thanh toán"}</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={debtRow !== null}
        onClose={() => { setDebtRow(null); setDebtData(null); }}
        size="wide"
        title={`Công nợ · ${debtRow?.employee.fullName ?? ""}`}
      >
        <div className="hr-modal-body">
          <div className="hr-detail-grid">
            <div className="hr-detail-item"><span>Số dư công nợ</span><strong>{money(debtData?.balance ?? "0")}</strong></div>
            <div className="hr-detail-item"><span>Số bút toán</span><strong>{debtData?.entries.length ?? 0}</strong></div>
          </div>
          {debtData?.entries.length ? (
            <div className="hr-list">
              {debtData.entries.map((entry) => (
                <div className="hr-list-item" key={entry.id}>
                  <div className="hr-list-item-main">
                    <strong>{entry.direction === "INCREASE" ? "Tăng" : "Giảm"} · {entry.category} · {money(entry.amount)}</strong>
                    <p>{date(entry.createdAt)}{entry.note ? ` · ${entry.note}` : ""}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="hr-empty"><strong>Không có bút toán</strong><p>Nhân viên chưa có khoản công nợ nào được ghi nhận.</p></div>
          )}

          {canManage && (
            <>
              <div className="hr-divider" />
              <h3 className="hr-panel-title">Ghi nhận công nợ</h3>
              <div className="hr-form-grid">
                <div className="hr-field">
                  <label htmlFor="hr-debt-amount">Số tiền</label>
                  <input className="hr-input" id="hr-debt-amount" inputMode="decimal" onChange={(inputEvent) => setDebtForm({ ...debtForm, amount: inputEvent.target.value })} value={debtForm.amount} />
                </div>
                <div className="hr-field">
                  <label htmlFor="hr-debt-direction">Chiều</label>
                  <select className="hr-select" id="hr-debt-direction" onChange={(selectEvent) => setDebtForm({ ...debtForm, direction: selectEvent.target.value as DebtDirection })} value={debtForm.direction}>
                    <option value="INCREASE">Tăng công nợ</option>
                    <option value="DECREASE">Giảm công nợ</option>
                  </select>
                </div>
                <div className="hr-field hr-field-full">
                  <label htmlFor="hr-debt-category">Loại công nợ</label>
                  <input className="hr-input" id="hr-debt-category" maxLength={50} onChange={(inputEvent) => setDebtForm({ ...debtForm, category: inputEvent.target.value })} value={debtForm.category} />
                </div>
                <div className="hr-field hr-field-full">
                  <label htmlFor="hr-debt-note">Ghi chú</label>
                  <textarea className="hr-textarea" id="hr-debt-note" maxLength={1000} onChange={(inputEvent) => setDebtForm({ ...debtForm, note: inputEvent.target.value })} value={debtForm.note} />
                </div>
              </div>
              <div className="hr-modal-footer">
                <Button disabled={action.busy} onClick={() => void saveDebt()} type="button">{action.busy ? "Đang lưu…" : "Ghi nhận"}</Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </AppLayout>
  );
}
