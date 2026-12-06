import "@/styles/hr.css";

import { useState } from "react";
import { toast } from "react-toastify";

import { useConfirm } from "@/components/common/confirm-provider";
import { Alert } from "@/components/ui/alert";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { money, today, useAction, useLoad } from "@/pages/purchases/shared";
import {
  deleteEmployeeSalary,
  listEmployeeSalaries,
  saveEmployeeSalary,
  type SalarySetupItem,
} from "@/services/hr.service";

type PaymentType = "FIXED" | "HOURLY" | "DAILY" | "SHIFT";

interface SalaryForm {
  paymentType: PaymentType;
  rate: string;
  templateId: string;
  allowanceIds: string[];
  deductionIds: string[];
  effectiveFrom: string;
  note: string;
}

const paymentTypes: Array<{ value: PaymentType; label: string }> = [
  { value: "FIXED", label: "Cố định" },
  { value: "HOURLY", label: "Theo giờ" },
  { value: "DAILY", label: "Theo ngày" },
  { value: "SHIFT", label: "Theo ca" },
];

function emptyForm(): SalaryForm {
  return {
    paymentType: "FIXED",
    rate: "",
    templateId: "",
    allowanceIds: [],
    deductionIds: [],
    effectiveFrom: today(),
    note: "",
  };
}

function paymentLabel(value: PaymentType): string {
  return paymentTypes.find((item) => item.value === value)?.label ?? value;
}

// Chọn/bỏ chọn một khoản phụ cấp hoặc giảm trừ.
function toggleId(values: string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];
}

export function SalariesPage() {
  const { can } = usePermissions();
  const canManage = can("payroll.manage");
  const action = useAction((message) => toast.error(message));
  const confirm = useConfirm();
  const salaries = useLoad(() => listEmployeeSalaries(), []);
  const [activeItem, setActiveItem] = useState<SalarySetupItem | null>(null);
  const [form, setForm] = useState<SalaryForm>(emptyForm);

  const openConfig = (item: SalarySetupItem) => {
    setActiveItem(item);
    setForm({
      paymentType: item.salary?.paymentType ?? "FIXED",
      rate: item.salary?.rate ?? "",
      templateId: item.salary?.templateId ?? "",
      allowanceIds: item.salary?.allowanceIds ?? [],
      deductionIds: item.salary?.deductionIds ?? [],
      effectiveFrom: item.salary?.effectiveFrom ?? today(),
      note: item.salary?.note ?? "",
    });
  };

  const closeEditor = () => {
    setActiveItem(null);
  };

  const save = () => {
    if (!activeItem) return;
    const rate = form.rate.trim().replace(/,/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(rate)) {
      toast.error("Mức lương phải là số thập phân hợp lệ, tối đa 2 chữ số thập phân.");
      return;
    }
    if (!form.effectiveFrom) {
      toast.error("Vui lòng chọn ngày áp dụng.");
      return;
    }

    const payload = {
      paymentType: form.paymentType,
      rate,
      templateId: form.templateId || null,
      allowanceIds: form.allowanceIds,
      deductionIds: form.deductionIds,
      effectiveFrom: form.effectiveFrom,
      note: form.note.trim() || null,
    };

    void action.run(async () => {
      await saveEmployeeSalary(activeItem.employee.id, payload);
      toast.success(`Đã lưu cấu hình lương của ${activeItem.employee.fullName}.`);
      closeEditor();
      salaries.reload();
    });
  };

  const remove = () => {
    if (!activeItem) return;
    const employee = activeItem.employee;
    void confirm({
      title: "Xóa cấu hình lương",
      message: `Bạn có chắc muốn xóa cấu hình lương của "${employee.fullName}"? Nhân viên này sẽ không được tính lương cho đến khi cấu hình lại.`,
      confirmLabel: "Xóa cấu hình",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteEmployeeSalary(employee.id);
        toast.success("Đã xóa cấu hình lương.");
        closeEditor();
        salaries.reload();
      });
    });
  };

  const items = salaries.data?.items ?? [];
  const templates = salaries.data?.templates ?? [];
  const allowances = salaries.data?.allowances ?? [];
  const deductions = salaries.data?.deductions ?? [];
  // Chinh sach da ngung van hien neu nhan vien dang duoc gan, de nguoi dung biet ma bo chon.
  const availableAllowances = allowances.filter((item) =>
    item.isActive || form.allowanceIds.includes(item.id));
  const availableDeductions = deductions.filter((item) =>
    item.isActive || form.deductionIds.includes(item.id));

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow">Tiền lương · Nhân viên</span>
            <h1>Cấu hình lương nhân viên</h1>
            <p className="hr-subtitle">
              Khai báo hình thức trả lương, mức lương, mẫu hoa hồng và các khoản phụ cấp/giảm trừ cho từng nhân viên.
            </p>
          </div>
        </header>

        {(salaries.error || action.error) && (
          <Alert variant="destructive">{salaries.error || action.error}</Alert>
        )}

        <section className="hr-panel">
          <h2 className="hr-panel-title">Cách tính lương cơ bản</h2>
          <p className="hr-panel-note">
            Lương cơ bản là số tiền trước phụ cấp, hoa hồng và giảm trừ; được tính từ cấu hình của nhân viên và công thực tế trong kỳ.
          </p>
          <div className="hr-list">
            <div className="hr-list-item">
              <div className="hr-list-item-main">
                <strong>Lương cố định</strong>
                <p>Lấy nguyên mức lương đã khai báo, không nhân theo số ngày hay số giờ công.</p>
              </div>
            </div>
            <div className="hr-list-item">
              <div className="hr-list-item-main">
                <strong>Lương theo giờ</strong>
                <p>Mức lương nhân với số giờ thực tế đã chấm công trong kỳ. Ngày lễ được chọn vẫn tính theo số giờ làm thực tế.</p>
              </div>
            </div>
            <div className="hr-list-item">
              <div className="hr-list-item-main">
                <strong>Lương theo ngày hoặc theo ca</strong>
                <p>Mức lương nhân với số ngày công thực tế trong kỳ. Ngày lễ được chọn vẫn tính theo số ngày làm thực tế.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="hr-panel">
          <h2 className="hr-panel-title">Danh sách nhân viên</h2>
          <p className="hr-panel-note">
            Nhân viên chưa cấu hình sẽ không được tính lương trong kỳ. Có thể cấu hình lại bất cứ lúc nào.
          </p>
          {items.length === 0 ? (
            <div className="hr-empty">
              <strong>Chưa có nhân viên</strong>
              <p>Thêm nhân viên ở trang Nhân sự trước khi khai báo lương.</p>
            </div>
          ) : (
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Nhân viên</th>
                    <th>Trạng thái</th>
                    <th>Cấu hình</th>
                    <th>Hình thức</th>
                    <th className="hr-table-num">Mức lương</th>
                    <th>Mẫu lương</th>
                    <th>Áp dụng từ</th>
                    <th className="hr-table-num">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.employee.id}>
                      <td>
                        <span className="hr-cell-main">{item.employee.fullName}</span>
                        <span className="hr-cell-sub">
                          {item.employee.code}
                          {item.employee.email ? ` · ${item.employee.email}` : ""}
                        </span>
                      </td>
                      <td>
                        <span className={`hr-chip ${item.employee.status === "ACTIVE" ? "active" : "warn"}`}>
                          {item.employee.status === "ACTIVE" ? "Đang làm việc" : "Ngừng làm việc"}
                        </span>
                      </td>
                      <td>
                        <span className={`hr-chip ${item.configured ? "active" : "warn"}`}>
                          {item.configured ? "Đã cấu hình" : "Chưa cấu hình"}
                        </span>
                      </td>
                      <td>{item.salary ? paymentLabel(item.salary.paymentType) : "—"}</td>
                      <td className="hr-table-num">{item.salary ? money(item.salary.rate) : "—"}</td>
                      <td>
                        {item.salary?.templateId
                          ? templates.find((template) => template.id === item.salary?.templateId)?.name ?? "—"
                          : "—"}
                      </td>
                      <td>{item.salary?.effectiveFrom ?? "—"}</td>
                      <td className="hr-table-num">
                        {canManage && (
                          <Button
                            disabled={action.busy}
                            onClick={() => openConfig(item)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Cấu hình
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <Modal
          onClose={closeEditor}
          open={activeItem !== null}
          size="wide"
          title={activeItem ? `Cấu hình lương · ${activeItem.employee.fullName}` : "Cấu hình lương"}
        >
          <div className="hr-modal-body">
            <div className="hr-form-grid">
              <div className="hr-field">
                <label htmlFor="salary-payment-type">Hình thức trả lương</label>
                <select
                  className="hr-select"
                  disabled={action.busy}
                  id="salary-payment-type"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      paymentType: event.target.value as PaymentType,
                    }))
                  }
                  value={form.paymentType}
                >
                  {paymentTypes.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <p className="hr-hint">Cố định lấy nguyên mức lương; các hình thức còn lại nhân theo giờ hoặc ngày công.</p>
              </div>

              <div className="hr-field">
                <label htmlFor="salary-rate">Mức lương (VND)</label>
                <input
                  className="hr-input"
                  disabled={action.busy}
                  id="salary-rate"
                  inputMode="decimal"
                  onChange={(event) => setForm((current) => ({ ...current, rate: event.target.value }))}
                  placeholder="1000000.00"
                  type="text"
                  value={form.rate}
                />
                <p className="hr-hint">Nhập chuỗi thập phân, tối đa 2 chữ số sau dấu chấm.</p>
              </div>

              <div className="hr-field">
                <label htmlFor="salary-template">Mẫu lương / hoa hồng</label>
                <select
                  className="hr-select"
                  disabled={action.busy}
                  id="salary-template"
                  onChange={(event) =>
                    setForm((current) => ({ ...current, templateId: event.target.value }))
                  }
                  value={form.templateId}
                >
                  <option value="">Không dùng mẫu</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>{template.name}</option>
                  ))}
                </select>
              </div>

              <div className="hr-field">
                <label htmlFor="salary-effective-from">Áp dụng từ ngày</label>
                <input
                  className="hr-input"
                  disabled={action.busy}
                  id="salary-effective-from"
                  onChange={(event) =>
                    setForm((current) => ({ ...current, effectiveFrom: event.target.value }))
                  }
                  required
                  type="date"
                  value={form.effectiveFrom}
                />
              </div>
            </div>

            <div className="hr-divider" />

            <div className="hr-field">
              <span className="hr-label">Phụ cấp áp dụng</span>
              {availableAllowances.length ? (
                <div className="hr-list">
                  {availableAllowances.map((allowance) => (
                    <label className="hr-check" key={allowance.id}>
                      <input
                        checked={form.allowanceIds.includes(allowance.id)}
                        disabled={action.busy || (!allowance.isActive && !form.allowanceIds.includes(allowance.id))}
                        onChange={() =>
                          setForm((current) => ({
                            ...current,
                            allowanceIds: toggleId(current.allowanceIds, allowance.id),
                          }))
                        }
                        type="checkbox"
                      />
                      <span>
                        {allowance.name} · {allowance.amountType === "PERCENT" ? `${allowance.amount}%` : money(allowance.amount)}
                        {allowance.amountType === "AMOUNT" && allowance.applyMode === "PER_DAY" ? " / ngày công" : " / kỳ"}
                        {!allowance.isActive && " · Ngừng áp dụng"}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="hr-hint">Chưa có phụ cấp đang áp dụng. Phụ cấp được khai báo ở trang Phụ cấp / Giảm trừ.</p>
              )}
            </div>

            <div className="hr-field">
              <span className="hr-label">Giảm trừ áp dụng</span>
              {availableDeductions.length ? (
                <div className="hr-list">
                  {availableDeductions.map((deduction) => (
                    <label className="hr-check" key={deduction.id}>
                      <input
                        checked={form.deductionIds.includes(deduction.id)}
                        disabled={action.busy || (!deduction.isActive && !form.deductionIds.includes(deduction.id))}
                        onChange={() =>
                          setForm((current) => ({
                            ...current,
                            deductionIds: toggleId(current.deductionIds, deduction.id),
                          }))
                        }
                        type="checkbox"
                      />
                      <span>
                        {deduction.name} · {deduction.amountType === "PERCENT" ? `${deduction.amount}%` : money(deduction.amount)}
                        {deduction.reasonType === "FIXED"
                          ? " · trừ mỗi kỳ"
                          : deduction.reasonType === "LATE" ? " · trừ theo đi muộn" : " · trừ theo về sớm"}
                        {!deduction.isActive && " · Ngừng áp dụng"}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="hr-hint">Chưa có giảm trừ đang áp dụng. Giảm trừ được khai báo ở trang Phụ cấp / Giảm trừ.</p>
              )}
            </div>

            <div className="hr-field">
              <label htmlFor="salary-note">Ghi chú</label>
              <textarea
                className="hr-textarea"
                disabled={action.busy}
                id="salary-note"
                maxLength={1000}
                onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
                value={form.note}
              />
            </div>

            <div className="hr-modal-footer">
              {activeItem?.configured && (
                <Button disabled={action.busy} onClick={remove} type="button" variant="destructive">
                  Xóa cấu hình
                </Button>
              )}
              <Button disabled={action.busy} onClick={closeEditor} type="button" variant="outline">
                Hủy
              </Button>
              {canManage && (
                <Button disabled={action.busy} onClick={save} type="button">
                  {action.busy ? "Đang lưu…" : "Lưu cấu hình"}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      </div>
    </AppLayout>
  );
}
