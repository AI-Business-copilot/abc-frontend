import "@/styles/hr.css";

import { useEffect, useState } from "react";
import { toast } from "react-toastify";

import { Alert } from "@/components/ui/alert";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/hooks/use-permissions";
import { useAction, useLoad } from "@/pages/purchases/shared";
import {
  getPayrollSetting,
  holidayDateLabel,
  savePayrollSetting,
  type PayrollSetting,
} from "@/services/hr.service";

// Chọn/bỏ chọn một id trong danh sách của thiết lập.
function toggleId(values: string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];
}

export function PayrollSettingsPage() {
  const { can } = usePermissions();
  const canManage = can("payroll.manage");
  const action = useAction((message) => toast.error(message));
  const setting = useLoad(() => getPayrollSetting(), []);
  const [form, setForm] = useState<PayrollSetting | null>(null);

  // Nạp dữ liệu từ API vào form một lần, sau đó người dùng tự cập nhật trước khi lưu.
  useEffect(() => {
    if (setting.data && !form) setForm(setting.data.setting);
  }, [setting.data, form]);

  const save = () => {
    if (!form) return;
    if (!Number.isInteger(form.startDayOfMonth) || form.startDayOfMonth < 1 || form.startDayOfMonth > 28) {
      toast.error("Ngày bắt đầu kỳ phải là số nguyên từ 1 đến 28.");
      return;
    }
    if (form.periodType === "CUSTOM" && (!form.fromDate || !form.toDate)) {
      toast.error("Vui lòng chọn đầy đủ từ ngày và đến ngày cho kỳ tùy chỉnh.");
      return;
    }
    if (form.periodType === "CUSTOM" && form.toDate && form.fromDate && form.toDate < form.fromDate) {
      toast.error("Đến ngày phải sau từ ngày.");
      return;
    }
    if (!form.applyToAll && form.employeeIds.length === 0) {
      toast.error("Chọn ít nhất một nhân viên được hưởng ngày lễ tính lương.");
      return;
    }
    void action.run(async () => {
      const response = await savePayrollSetting(form);
      setForm(response.setting);
      toast.success("Đã lưu thiết lập kỳ lương.");
      setting.reload();
    });
  };

  const holidays = setting.data?.holidays ?? [];
  const employees = setting.data?.employees ?? [];

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow">Tiền lương · Thiết lập</span>
            <h1>Thiết lập kỳ lương</h1>
            <p className="hr-subtitle">
              Xác định ngày bắt đầu kỳ, chế độ hoa hồng, các ngày lễ vẫn tính công và nhân viên được hưởng ngày lễ.
            </p>
          </div>
          <div className="hr-head-actions">
            {canManage && (
              <Button
                disabled={action.busy || setting.loading || !form}
                onClick={save}
                type="button"
              >
                {action.busy ? "Đang lưu…" : "Lưu thiết lập"}
              </Button>
            )}
          </div>
        </header>

        {(setting.error || action.error) && (
          <Alert variant="destructive">{setting.error || action.error}</Alert>
        )}

        {!form ? (
          <section className="hr-panel">
            <div className="hr-empty">
              <strong>Chưa tải được thiết lập</strong>
              <p>Vui lòng tải lại trang để xem cấu hình kỳ lương hiện tại.</p>
            </div>
          </section>
        ) : (
          <>
            <div className="hr-grid hr-grid-2">
              <section className="hr-panel">
                <h2 className="hr-panel-title">Kỳ lương và hoa hồng</h2>
                <p className="hr-panel-note">
                  Các thiết lập này áp dụng chung khi tổng hợp lương cho toàn bộ doanh nghiệp.
                </p>
                <div className="hr-form-grid">
                  <div className="hr-field hr-field-full">
                    <span className="hr-label">Loại kỳ lương</span>
                    <div className="hr-pill-group">
                      {(["MONTH", "CUSTOM"] as const).map((value) => (
                        <button
                          aria-pressed={form.periodType === value}
                          className="hr-pill"
                          disabled={!canManage || action.busy}
                          key={value}
                          onClick={() =>
                            setForm((current) =>
                              current ? { ...current, periodType: value } : current,
                            )
                          }
                          type="button"
                        >
                          {value === "MONTH" ? "Theo tháng" : "Tùy chỉnh"}
                        </button>
                      ))}
                    </div>
                    <p className="hr-hint">
                      Theo tháng: kỳ lặp lại hằng tháng. Tùy chỉnh: một đoạn ngày cố định.
                    </p>
                  </div>

                  <div className="hr-field">
                    <label htmlFor="payroll-start-day">Ngày bắt đầu kỳ (1-28)</label>
                    <input
                      className="hr-input"
                      disabled={!canManage || action.busy}
                      id="payroll-start-day"
                      max={28}
                      min={1}
                      onChange={(event) =>
                        setForm((current) =>
                          current
                            ? { ...current, startDayOfMonth: Number(event.target.value) }
                            : current,
                        )
                      }
                      type="number"
                      value={form.startDayOfMonth}
                    />
                    <p className="hr-hint">Kỳ tính từ ngày này đến hết ngày trước đó của tháng sau.</p>
                  </div>

                  {form.periodType === "CUSTOM" && (
                    <>
                      <div className="hr-field">
                        <label htmlFor="payroll-from-date">Từ ngày</label>
                        <input
                          className="hr-input"
                          disabled={!canManage || action.busy}
                          id="payroll-from-date"
                          onChange={(event) =>
                            setForm((current) =>
                              current ? { ...current, fromDate: event.target.value } : current,
                            )
                          }
                          required
                          type="date"
                          value={form.fromDate ?? ""}
                        />
                      </div>
                      <div className="hr-field">
                        <label htmlFor="payroll-to-date">Đến ngày</label>
                        <input
                          className="hr-input"
                          disabled={!canManage || action.busy}
                          id="payroll-to-date"
                          onChange={(event) =>
                            setForm((current) =>
                              current ? { ...current, toDate: event.target.value } : current,
                            )
                          }
                          required
                          type="date"
                          value={form.toDate ?? ""}
                        />
                      </div>
                    </>
                  )}

                  <label className="hr-check hr-field-full">
                    <input
                      checked={form.hasCommission}
                      disabled={!canManage || action.busy}
                      onChange={(event) =>
                        setForm((current) =>
                          current ? { ...current, hasCommission: event.target.checked } : current,
                        )
                      }
                      type="checkbox"
                    />
                    <span>Tính hoa hồng trong kỳ lương</span>
                  </label>
                  <p className="hr-hint hr-field-full">
                    Bỏ chọn sẽ tạm ngưng hoa hồng dù mẫu lương của nhân viên vẫn còn cấu hình.
                  </p>
                </div>
              </section>

              <section className="hr-panel">
                <h2 className="hr-panel-title">Phạm vi hưởng ngày lễ tính lương</h2>
                <p className="hr-panel-note">
                  Kỳ lương áp dụng chung cho doanh nghiệp. Phạm vi dưới đây chỉ quyết định ai được hưởng các ngày lễ đã chọn.
                </p>
                <div className="hr-form-grid">
                  <label className="hr-check hr-field-full">
                    <input
                      checked={form.applyToAll}
                      disabled={!canManage || action.busy}
                      onChange={(event) =>
                        setForm((current) =>
                          current ? { ...current, applyToAll: event.target.checked } : current,
                        )
                      }
                      type="checkbox"
                    />
                    <span>Tất cả nhân viên đều được hưởng ngày lễ tính lương</span>
                  </label>

                  {!form.applyToAll && (
                    <div className="hr-field hr-field-full">
                      <span className="hr-label">Nhân viên được hưởng</span>
                      {employees.length ? (
                        <div className="hr-list">
                          {employees.map((employee) => (
                            <label className="hr-check" key={employee.id}>
                              <input
                                checked={form.employeeIds.includes(employee.id)}
                                disabled={!canManage || action.busy}
                                onChange={() =>
                                  setForm((current) =>
                                    current
                                      ? {
                                          ...current,
                                          employeeIds: toggleId(current.employeeIds, employee.id),
                                        }
                                      : current,
                                  )
                                }
                                type="checkbox"
                              />
                              <span>
                                {employee.fullName} · {employee.code}
                              </span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="hr-hint">Chưa có nhân viên đang làm việc để chọn.</p>
                      )}
                      <p className="hr-hint">Chỉ nhân viên được chọn mới được hưởng các ngày lễ tính lương ở dưới.</p>
                    </div>
                  )}

                  <div className="hr-field hr-field-full">
                    <span className="hr-label">Ngày lễ tính lương</span>
                    {holidays.length ? (
                      <div className="hr-list">
                        {holidays.map((holiday) => (
                          <label className="hr-check" key={holiday.id}>
                            <input
                              checked={form.paidHolidayIds.includes(holiday.id)}
                              disabled={!canManage || action.busy}
                              onChange={() =>
                                setForm((current) =>
                                  current
                                    ? {
                                        ...current,
                                        paidHolidayIds: toggleId(current.paidHolidayIds, holiday.id),
                                      }
                                    : current,
                                )
                              }
                              type="checkbox"
                            />
                            <span>
                              {holiday.name} · {holidayDateLabel(holiday)}
                            </span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className="hr-hint">Chưa có ngày lễ nào. Thêm ngày lễ ở phần Chấm công trước.</p>
                    )}
                    <p className="hr-hint">
                      Chỉ các ngày lễ được chọn mới được tính công. Số giờ/ngày hưởng theo đúng thời gian
                      đã chấm công, không tự cộng thêm 8 giờ.
                    </p>
                  </div>
                </div>
              </section>
            </div>

            <section className="hr-panel">
              <h2 className="hr-panel-title">Ý nghĩa của từng thiết lập</h2>
              <p className="hr-panel-note">
                Đọc kỹ trước khi lưu để tránh tính sai lương toàn doanh nghiệp.
              </p>
              <div className="hr-list">
                <div className="hr-list-item">
                  <div className="hr-list-item-main">
                    <strong>Ngày bắt đầu kỳ</strong>
                    <p>Mốc bắt đầu kỳ tính lương hằng tháng; thay đổi mốc sẽ đổi đoạn ngày được tổng hợp.</p>
                  </div>
                </div>
                <div className="hr-list-item">
                  <div className="hr-list-item-main">
                    <strong>Loại kỳ lương</strong>
                    <p>
                      Theo tháng lặp lại mỗi tháng (chỉ cần ngày bắt đầu). Tùy chỉnh dùng từ ngày/đến ngày
                      và bắt buộc phải có cả hai.
                    </p>
                  </div>
                </div>
                <div className="hr-list-item">
                  <div className="hr-list-item-main">
                    <strong>Hoa hồng</strong>
                    <p>Cộng thêm hoa hồng từ mẫu lương nếu nằm trong kỳ và thiết lập này đang bật.</p>
                  </div>
                </div>
                <div className="hr-list-item">
                  <div className="hr-list-item-main">
                    <strong>Phạm vi & ngày lễ</strong>
                    <p>
                      Phạm vi chỉ quyết định ai được hưởng các ngày lễ đã chọn. Công thực tế vẫn lấy từ
                      chấm công, nên làm 4 giờ trong ngày lễ chỉ hưởng 4 giờ.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}
