import "@/styles/hr.css";

import { useRef, useState, type ChangeEvent } from "react";
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "react-toastify";

import { useConfirm } from "@/components/common/confirm-provider";
import { Alert } from "@/components/ui/alert";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { useAction, useLoad } from "@/pages/purchases/shared";
import {
  createSalaryTemplate,
  deleteSalaryTemplate,
  downloadCommissionTemplate,
  getPayrollSetting,
  importCommissionTiers,
  listSalaryTemplates,
  updateSalaryTemplate,
  type CommissionTier,
  type SalaryTemplate,
} from "@/services/hr.service";

type PeriodType = SalaryTemplate["periodType"];
type CommissionType = NonNullable<SalaryTemplate["commissionType"]>;
type RevenueMode = NonNullable<SalaryTemplate["revenueMode"]>;
type AboveMinimumBonusType = "FIXED" | "SALARY_PERCENT" | "EXCESS_REVENUE_PERCENT" | "LEGACY_COMBINED";

interface TemplateForm {
  name: string;
  periodType: PeriodType;
  customFrom: string;
  customTo: string;
  commissionEnabled: boolean;
  commissionType: CommissionType;
  revenueMode: RevenueMode;
  minRevenue: string;
  totalRevenueRatePercent: string;
  aboveMinimumBonusType: AboveMinimumBonusType;
  aboveMinimumBonusValue: string;
  legacyAboveMinimumRate: string;
  legacyAboveMinimumAmount: string;
  note: string;
  commissionTiers: CommissionTier[];
}

// Gia tri mac dinh khi tao moi hoac khi nhap bang hoa hong tu Excel.
function emptyForm(): TemplateForm {
  return {
    name: "",
    periodType: "MONTH",
    customFrom: "",
    customTo: "",
    commissionEnabled: false,
    commissionType: "PERSONAL_REVENUE",
    revenueMode: "TOTAL",
    minRevenue: "0",
    totalRevenueRatePercent: "0",
    aboveMinimumBonusType: "EXCESS_REVENUE_PERCENT",
    aboveMinimumBonusValue: "0",
    legacyAboveMinimumRate: "0",
    legacyAboveMinimumAmount: "0",
    note: "",
    commissionTiers: [],
  };
}

function formFromTemplate(template: SalaryTemplate): TemplateForm {
  const firstTier = template.commissionTiers[0];
  const hasLegacyCombinedBonus = Boolean(
    firstTier
    && !firstTier.bonusType
    && Number(firstTier.ratePercent) > 0
    && Number(firstTier.amount) > 0,
  );
  const aboveMinimumBonusType = firstTier?.bonusType
    ?? (hasLegacyCombinedBonus
      ? "LEGACY_COMBINED"
      : Number(firstTier?.amount ?? 0) > 0 ? "FIXED" : "EXCESS_REVENUE_PERCENT");
  return {
    name: template.name,
    periodType: template.periodType,
    customFrom: template.customFrom ?? "",
    customTo: template.customTo ?? "",
    commissionEnabled: template.commissionEnabled,
    commissionType: template.commissionType ?? "PERSONAL_REVENUE",
    revenueMode: template.revenueMode ?? "TOTAL",
    minRevenue: template.minRevenue ?? "0",
    totalRevenueRatePercent: firstTier?.ratePercent ?? "0",
    aboveMinimumBonusType,
    aboveMinimumBonusValue: aboveMinimumBonusType === "FIXED"
      ? firstTier?.amount ?? "0"
      : firstTier?.ratePercent ?? "0",
    legacyAboveMinimumRate: firstTier?.ratePercent ?? "0",
    legacyAboveMinimumAmount: firstTier?.amount ?? "0",
    note: template.note ?? "",
    commissionTiers: template.commissionTiers.map((tier) => ({ ...tier })),
  };
}

function periodLabel(template: SalaryTemplate, startDayOfMonth: number): string {
  return template.periodType === "MONTH"
    ? `Theo kỳ chung · ngày ${startDayOfMonth}`
    : `${template.customFrom ?? "…"} – ${template.customTo ?? "…"}`;
}

function monthlyPeriodPreview(startDay: number) {
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), startDay));
  if (today.getUTCDate() < startDay) start.setUTCMonth(start.getUTCMonth() - 1);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, startDay - 1));
  const format = (value: Date) => new Intl.DateTimeFormat("vi-VN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(value);
  return `${format(start)} – ${format(end)}`;
}

function commissionLabel(template: SalaryTemplate): string {
  if (!template.commissionEnabled) return "Không dùng";
  const typeLabel = template.commissionType === "GROSS_PROFIT"
    ? "Lợi nhuận gộp"
    : template.commissionType === "STORE_REVENUE"
      ? "Doanh thu cửa hàng"
      : "Doanh thu cá nhân";
  const modeLabel = template.commissionType === "PERSONAL_REVENUE"
    ? ` · ${template.revenueMode === "TIER" ? "Theo bậc" : template.revenueMode === "ABOVE_MIN" ? "Vượt mức" : "Tổng doanh thu"}`
    : "";
  return `${typeLabel}${modeLabel}`;
}

const commissionTypes: Array<{ value: CommissionType; label: string }> = [
  { value: "PERSONAL_REVENUE", label: "Doanh thu cá nhân" },
  { value: "GROSS_PROFIT", label: "Lợi nhuận gộp cửa hàng" },
  { value: "STORE_REVENUE", label: "Doanh thu cửa hàng" },
];

const revenueModes: Array<{ value: RevenueMode; label: string }> = [
  { value: "TOTAL", label: "Tổng doanh thu" },
  { value: "TIER", label: "Theo từng bậc" },
  { value: "ABOVE_MIN", label: "Phần vượt doanh thu tối thiểu" },
];

export function SalaryTemplatesPage() {
  const { can } = usePermissions();
  const canManage = can("payroll.manage");
  const action = useAction((message) => toast.error(message));
  const confirm = useConfirm();
  const templates = useLoad(() => listSalaryTemplates(), []);
  const payrollSetting = useLoad(() => getPayrollSetting(), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SalaryTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const isTiered = form.commissionEnabled
    && form.commissionType === "PERSONAL_REVENUE"
    && form.revenueMode === "TIER";

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setEditorOpen(true);
  };

  const openEdit = (template: SalaryTemplate) => {
    setEditing(template);
    setForm(formFromTemplate(template));
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditing(null);
  };

  const patchTier = (index: number, field: keyof CommissionTier, value: string) => {
    setForm((current) => ({
      ...current,
      commissionTiers: current.commissionTiers.map((tier, position) =>
        position === index ? { ...tier, [field]: value } : tier,
      ),
    }));
  };

  const addTier = () => {
    setForm((current) => ({
      ...current,
      commissionTiers: [
        ...current.commissionTiers,
        { name: "", fromAmount: "0", ratePercent: "0", amount: "0" },
      ],
    }));
  };

  const removeTier = (index: number) => {
    setForm((current) => ({
      ...current,
      commissionTiers: current.commissionTiers.filter((_, position) => position !== index),
    }));
  };

  // Import chỉ đọc Excel vào draft của modal; người dùng xem lại rồi mới lưu vào mẫu.
  const importTiers = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void action.run(async () => {
      const imported = await importCommissionTiers(file);
      if (editorOpen) {
        setForm((current) => ({
          ...current,
          commissionEnabled: true,
          commissionType: "PERSONAL_REVENUE",
          revenueMode: "TIER",
          commissionTiers: imported.tiers,
        }));
      } else {
        setEditing(null);
        setForm({
          ...emptyForm(),
          commissionEnabled: true,
          commissionType: "PERSONAL_REVENUE",
          revenueMode: "TIER",
          commissionTiers: imported.tiers,
        });
      }
      setEditorOpen(true);
      toast.success(`Đã đọc ${imported.tiers.length} bậc hoa hồng. Kiểm tra trước khi lưu vào mẫu.`);
      if (imported.errors.length) {
        toast.warn(`Có ${imported.errors.length} dòng bị bỏ qua do sai định dạng.`);
      }
    });
  };

  const downloadTemplate = () => {
    void action.run(async () => {
      await downloadCommissionTemplate();
      toast.success("Đã tải file mẫu bậc hoa hồng.");
    });
  };

  const save = () => {
    if (!form.name.trim()) {
      toast.error("Vui lòng nhập tên mẫu lương.");
      return;
    }
    if (form.periodType === "CUSTOM" && (!form.customFrom || !form.customTo)) {
      toast.error("Vui lòng chọn đầy đủ từ ngày và đến ngày cho kỳ tùy chỉnh.");
      return;
    }
    if (form.periodType === "CUSTOM" && form.customTo < form.customFrom) {
      toast.error("Đến ngày phải sau từ ngày.");
      return;
    }

    let commissionTiers = form.commissionTiers;
    if (form.commissionEnabled) {
      if (form.commissionType === "PERSONAL_REVENUE" && form.revenueMode === "TIER") {
        commissionTiers = form.commissionTiers;
      } else if (form.commissionType === "PERSONAL_REVENUE" && form.revenueMode === "ABOVE_MIN") {
        commissionTiers = [{
          name: "Vượt doanh thu tối thiểu",
          fromAmount: "0",
          ratePercent: form.aboveMinimumBonusType === "FIXED" ? "0"
            : form.aboveMinimumBonusType === "LEGACY_COMBINED" ? form.legacyAboveMinimumRate
              : form.aboveMinimumBonusValue,
          amount: form.aboveMinimumBonusType === "FIXED" ? form.aboveMinimumBonusValue
            : form.aboveMinimumBonusType === "LEGACY_COMBINED" ? form.legacyAboveMinimumAmount : "0",
          ...(form.aboveMinimumBonusType === "LEGACY_COMBINED"
            ? {}
            : { bonusType: form.aboveMinimumBonusType }),
        }];
      } else {
        commissionTiers = [{
          name: "Tổng doanh thu",
          fromAmount: "0",
          ratePercent: form.totalRevenueRatePercent,
          amount: "0",
        }];
      }
    }
    const payload = {
      name: form.name,
      periodType: form.periodType,
      periodStartDay: form.periodType === "MONTH" ? payrollSetting.data?.setting.startDayOfMonth ?? 1 : null,
      periodEndDay: null,
      customFrom: form.periodType === "CUSTOM" ? form.customFrom : null,
      customTo: form.periodType === "CUSTOM" ? form.customTo : null,
      commissionEnabled: form.commissionEnabled,
      commissionType: form.commissionEnabled ? form.commissionType : null,
      revenueMode: form.commissionEnabled && form.commissionType === "PERSONAL_REVENUE"
        ? form.revenueMode
        : null,
      minRevenue: form.commissionEnabled && form.commissionType === "PERSONAL_REVENUE"
        && form.revenueMode === "ABOVE_MIN"
        ? form.minRevenue
        : null,
      commissionTiers,
      note: form.note.trim() || null,
    };

    void action.run(async () => {
      if (editing) await updateSalaryTemplate(editing.id, payload);
      else await createSalaryTemplate(payload);
      toast.success(editing ? "Đã cập nhật mẫu lương." : "Đã tạo mẫu lương mới.");
      closeEditor();
      templates.reload();
    });
  };

  const remove = (template: SalaryTemplate) => {
    void confirm({
      title: "Xóa mẫu lương",
      message: `Bạn có chắc muốn xóa mẫu lương "${template.name}"? Mẫu đang được nhân viên sử dụng sẽ không xóa được.`,
      confirmLabel: "Xóa mẫu lương",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteSalaryTemplate(template.id);
        toast.success("Đã xóa mẫu lương.");
        templates.reload();
      });
    });
  };

  const rows = templates.data?.templates ?? [];

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow">Tiền lương · Mẫu lương</span>
            <h1>Mẫu lương & hoa hồng</h1>
            <p className="hr-subtitle">
              Thiết lập kỳ lương và bậc hoa hồng dùng chung, sau đó gán cho từng nhân viên ở trang Cấu hình lương.
            </p>
          </div>
          <div className="hr-head-actions">
            <Button disabled={action.busy} onClick={downloadTemplate} type="button" variant="outline">
              <Download size={16} /> Tải file mẫu
            </Button>
            {canManage && (
              <>
                <Button
                  disabled={action.busy}
                  onClick={() => fileInput.current?.click()}
                  type="button"
                  variant="outline"
                >
                  <Upload size={16} /> Import bậc hoa hồng
                </Button>
                <Button disabled={action.busy} onClick={openCreate} type="button">
                  <Plus size={16} /> Tạo mẫu lương
                </Button>
              </>
            )}
          </div>
        </header>

        <input
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hr-input"
          hidden
          onChange={importTiers}
          ref={fileInput}
          type="file"
        />

        {(templates.error || payrollSetting.error || action.error) && (
          <Alert variant="destructive">{templates.error || payrollSetting.error || action.error}</Alert>
        )}

        <section className="hr-panel">
          <h2 className="hr-panel-title">Danh sách mẫu lương</h2>
          <p className="hr-panel-note">
            Mẫu chỉ định cách tính hoa hồng; lương cơ bản vẫn lấy theo cấu hình của từng nhân viên.
          </p>
          {rows.length === 0 ? (
            <div className="hr-empty">
              <strong>Chưa có mẫu lương</strong>
              <p>Tạo mẫu mới hoặc dùng file Excel mẫu để nhập nhanh các bậc hoa hồng.</p>
            </div>
          ) : (
            <div className="hr-table-wrap">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Tên mẫu</th>
                    <th>Kỳ áp dụng</th>
                    <th>Cấu hình hoa hồng</th>
                    <th className="hr-table-num">Số bậc</th>
                    <th className="hr-table-num">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((template) => (
                    <tr key={template.id}>
                      <td>
                        <span className="hr-cell-main">{template.name}</span>
                        {template.note && <span className="hr-cell-sub">{template.note}</span>}
                      </td>
                      <td>{periodLabel(template, payrollSetting.data?.setting.startDayOfMonth ?? 1)}</td>
                      <td>
                        <span className={`hr-chip ${template.commissionEnabled ? "active" : ""}`}>
                          {commissionLabel(template)}
                        </span>
                      </td>
                      <td className="hr-table-num">
                        {template.commissionType === "PERSONAL_REVENUE" && template.revenueMode === "TIER"
                          ? template.commissionTiers.length
                          : "—"}
                      </td>
                      <td className="hr-table-num">
                        {canManage && (
                          <div className="hr-actions-row">
                            <button
                              aria-label={`Sửa ${template.name}`}
                              className="hr-icon-btn"
                              disabled={action.busy}
                              onClick={() => openEdit(template)}
                              title="Chỉnh sửa"
                              type="button"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              aria-label={`Xóa ${template.name}`}
                              className="hr-icon-btn danger"
                              disabled={action.busy}
                              onClick={() => remove(template)}
                              title="Xóa"
                              type="button"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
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
          open={editorOpen}
          size="wide"
          title={editing ? "Chỉnh sửa mẫu lương" : "Tạo mẫu lương mới"}
        >
          <div className="hr-modal-body">
            <div className="hr-form-grid">
              <div className="hr-field hr-field-full">
                <label htmlFor="template-name">Tên mẫu lương</label>
                <input
                  className="hr-input"
                  disabled={action.busy}
                  id="template-name"
                  maxLength={150}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  type="text"
                  value={form.name}
                />
              </div>

              <div className="hr-field">
                <label htmlFor="template-period-type">Kỳ áp dụng</label>
                <select
                  className="hr-select"
                  disabled={action.busy}
                  id="template-period-type"
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      periodType: event.target.value as PeriodType,
                    }))
                  }
                  value={form.periodType}
                >
                  <option value="MONTH">Theo tháng</option>
                  <option value="CUSTOM">Tùy chỉnh</option>
                </select>
              </div>

              {form.periodType === "MONTH" ? (
                <div className="hr-field hr-field-full">
                  <span className="hr-label">Kỳ lương tháng</span>
                  {payrollSetting.data ? (
                    <>
                      <output className="hr-input">{monthlyPeriodPreview(payrollSetting.data.setting.startDayOfMonth)}</output>
                      <span className="hr-hint">
                        Dùng ngày bắt đầu kỳ chung (ngày {payrollSetting.data.setting.startDayOfMonth}) đến ngày trước kỳ kế tiếp.
                      </span>
                    </>
                  ) : (
                    <span className="hr-hint">
                      {payrollSetting.loading ? "Đang tải thiết lập kỳ lương…" : payrollSetting.error}
                    </span>
                  )}
                </div>
              ) : (
                <>
                  <div className="hr-field">
                    <label htmlFor="template-custom-from">Từ ngày</label>
                    <input
                      className="hr-input"
                      disabled={action.busy}
                      id="template-custom-from"
                      onChange={(event) =>
                        setForm((current) => ({ ...current, customFrom: event.target.value }))
                      }
                      required
                      type="date"
                      value={form.customFrom}
                    />
                  </div>
                  <div className="hr-field">
                    <label htmlFor="template-custom-to">Đến ngày</label>
                    <input
                      className="hr-input"
                      disabled={action.busy}
                      id="template-custom-to"
                      onChange={(event) =>
                        setForm((current) => ({ ...current, customTo: event.target.value }))
                      }
                      required
                      type="date"
                      value={form.customTo}
                    />
                  </div>
                </>
              )}

              <label className="hr-check hr-field-full">
                <input
                  checked={form.commissionEnabled}
                  disabled={action.busy}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      commissionEnabled: event.target.checked,
                    }))
                  }
                  type="checkbox"
                />
                <span>Mẫu này có tính hoa hồng</span>
              </label>
            </div>

            {form.commissionEnabled && (
              <>
                <div className="hr-divider" />
                <div className="hr-form-grid">
                  <div className="hr-field">
                    <label htmlFor="template-commission-type">Loại hoa hồng</label>
                    <select
                      className="hr-select"
                      disabled={action.busy}
                      id="template-commission-type"
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          commissionType: event.target.value as CommissionType,
                        }))
                      }
                      value={form.commissionType}
                    >
                      {commissionTypes.map((item) => (
                        <option key={item.value} value={item.value}>{item.label}</option>
                      ))}
                    </select>
                  </div>

                  {form.commissionType === "PERSONAL_REVENUE" && (
                    <>
                      <div className="hr-field">
                        <label htmlFor="template-revenue-mode">Hình thức tính</label>
                        <select
                          className="hr-select"
                          disabled={action.busy}
                          id="template-revenue-mode"
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              revenueMode: event.target.value as RevenueMode,
                            }))
                          }
                          value={form.revenueMode}
                        >
                          {revenueModes.map((item) => (
                            <option key={item.value} value={item.value}>{item.label}</option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  {form.commissionType === "PERSONAL_REVENUE" && form.revenueMode === "ABOVE_MIN" ? (
                    <>
                      <div className="hr-field">
                        <label htmlFor="template-min-revenue">Doanh thu tối thiểu (VND)</label>
                        <input
                          className="hr-input"
                          disabled={action.busy}
                          id="template-min-revenue"
                          inputMode="decimal"
                          onChange={(event) =>
                            setForm((current) => ({ ...current, minRevenue: event.target.value }))
                          }
                          required
                          type="text"
                          value={form.minRevenue}
                        />
                      </div>
                      <div className="hr-field">
                        <label htmlFor="template-above-min-type">Cách tính phần vượt</label>
                        <select
                          className="hr-select"
                          disabled={action.busy}
                          id="template-above-min-type"
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              aboveMinimumBonusType: event.target.value as AboveMinimumBonusType,
                            }))
                          }
                          value={form.aboveMinimumBonusType}
                        >
                          <option value="FIXED">Tiền cố định</option>
                          <option value="SALARY_PERCENT">% lương cơ bản</option>
                          <option value="EXCESS_REVENUE_PERCENT">% doanh thu vượt</option>
                          {form.aboveMinimumBonusType === "LEGACY_COMBINED" && (
                            <option value="LEGACY_COMBINED">Giữ cấu hình cũ: cộng cả tiền và %</option>
                          )}
                        </select>
                      </div>
                      {form.aboveMinimumBonusType === "LEGACY_COMBINED" ? (
                        <>
                          <div className="hr-field">
                            <label htmlFor="template-legacy-above-rate">Tỷ lệ trên phần vượt (%)</label>
                            <input
                              className="hr-input"
                              disabled={action.busy}
                              id="template-legacy-above-rate"
                              inputMode="decimal"
                              onChange={(event) =>
                                setForm((current) => ({ ...current, legacyAboveMinimumRate: event.target.value }))
                              }
                              required
                              type="text"
                              value={form.legacyAboveMinimumRate}
                            />
                          </div>
                          <div className="hr-field">
                            <label htmlFor="template-legacy-above-amount">Tiền cố định (VND)</label>
                            <input
                              className="hr-input"
                              disabled={action.busy}
                              id="template-legacy-above-amount"
                              inputMode="decimal"
                              onChange={(event) =>
                                setForm((current) => ({ ...current, legacyAboveMinimumAmount: event.target.value }))
                              }
                              required
                              type="text"
                              value={form.legacyAboveMinimumAmount}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="hr-field hr-field-full">
                          <label htmlFor="template-above-min-value">
                            {form.aboveMinimumBonusType === "FIXED"
                              ? "Tiền thưởng (VND)"
                              : form.aboveMinimumBonusType === "SALARY_PERCENT"
                                ? "Tỷ lệ lương cơ bản (%)"
                                : "Tỷ lệ trên doanh thu vượt (%)"}
                          </label>
                          <input
                            className="hr-input"
                            disabled={action.busy}
                            id="template-above-min-value"
                            inputMode="decimal"
                            onChange={(event) =>
                              setForm((current) => ({ ...current, aboveMinimumBonusValue: event.target.value }))
                            }
                            required
                            type="text"
                            value={form.aboveMinimumBonusValue}
                          />
                          <p className="hr-hint">
                            Phần trăm lương tính trên lương cơ bản trong kỳ; phần trăm doanh thu chỉ tính trên phần vượt ngưỡng.
                          </p>
                        </div>
                      )}
                    </>
                  ) : !isTiered ? (
                    <div className="hr-field hr-field-full">
                      <label htmlFor="template-total-revenue-rate">
                        Tỷ lệ hoa hồng trên {form.commissionType === "PERSONAL_REVENUE"
                          ? "doanh thu cá nhân"
                          : form.commissionType === "GROSS_PROFIT" ? "lợi nhuận gộp cửa hàng" : "doanh thu cửa hàng"} (%)
                      </label>
                      <input
                        className="hr-input"
                        disabled={action.busy}
                        id="template-total-revenue-rate"
                        inputMode="decimal"
                        onChange={(event) =>
                          setForm((current) => ({ ...current, totalRevenueRatePercent: event.target.value }))
                        }
                        required
                        type="text"
                        value={form.totalRevenueRatePercent}
                      />
                    </div>
                  ) : null}

                  {isTiered && (
                  <div className="hr-field hr-field-full">
                    <span className="hr-label">Bậc hoa hồng</span>
                    <p className="hr-hint">
                      Tỷ lệ phần trăm và tiền cố định được cộng khi doanh thu đạt mức "Từ doanh thu".
                      Có thể tải file mẫu, import rồi kiểm tra tại đây trước khi lưu.
                    </p>
                    <div className="hr-table-wrap">
                      <table className="hr-table">
                        <thead>
                          <tr>
                            <th>Tên bậc</th>
                            <th className="hr-table-num">Từ doanh thu</th>
                            <th className="hr-table-num">Tỷ lệ (%)</th>
                            <th className="hr-table-num">Tiền cố định</th>
                            <th className="hr-table-num"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {form.commissionTiers.length === 0 ? (
                            <tr>
                              <td colSpan={5}>Chưa có bậc hoa hồng.</td>
                            </tr>
                          ) : form.commissionTiers.map((tier, index) => (
                            <tr key={`${index}-${tier.name}`}>
                              <td>
                                <input
                                  aria-label={`Tên bậc ${index + 1}`}
                                  className="hr-input"
                                  disabled={action.busy}
                                  maxLength={100}
                                  onChange={(event) => patchTier(index, "name", event.target.value)}
                                  type="text"
                                  value={tier.name}
                                />
                              </td>
                              <td className="hr-table-num">
                                <input
                                  aria-label={`Từ doanh thu bậc ${index + 1}`}
                                  className="hr-input"
                                  disabled={action.busy}
                                  inputMode="decimal"
                                  onChange={(event) => patchTier(index, "fromAmount", event.target.value)}
                                  type="text"
                                  value={tier.fromAmount}
                                />
                              </td>
                              <td className="hr-table-num">
                                <input
                                  aria-label={`Tỷ lệ bậc ${index + 1}`}
                                  className="hr-input"
                                  disabled={action.busy}
                                  inputMode="decimal"
                                  onChange={(event) => patchTier(index, "ratePercent", event.target.value)}
                                  type="text"
                                  value={tier.ratePercent}
                                />
                              </td>
                              <td className="hr-table-num">
                                <input
                                  aria-label={`Tiền cố định bậc ${index + 1}`}
                                  className="hr-input"
                                  disabled={action.busy}
                                  inputMode="decimal"
                                  onChange={(event) => patchTier(index, "amount", event.target.value)}
                                  type="text"
                                  value={tier.amount}
                                />
                              </td>
                              <td className="hr-table-num">
                                <button
                                  aria-label={`Xóa bậc ${index + 1}`}
                                  className="hr-icon-btn danger"
                                  disabled={action.busy}
                                  onClick={() => removeTier(index)}
                                  type="button"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="hr-actions-row">
                      <Button disabled={action.busy} onClick={addTier} size="sm" type="button" variant="outline">
                        <Plus size={15} /> Thêm bậc
                      </Button>
                      {canManage && (
                        <Button
                          disabled={action.busy}
                          onClick={() => fileInput.current?.click()}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          <Upload size={15} /> Import bậc hoa hồng
                        </Button>
                      )}
                    </div>
                  </div>
                  )}
                </div>
              </>
            )}

            <div className="hr-divider" />

            <div className="hr-field">
              <label htmlFor="template-note">Ghi chú</label>
              <textarea
                className="hr-textarea"
                disabled={action.busy}
                id="template-note"
                maxLength={1000}
                onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
                value={form.note}
              />
            </div>

            <div className="hr-modal-footer">
              <Button disabled={action.busy} onClick={closeEditor} type="button" variant="outline">
                Hủy
              </Button>
              {canManage && (
                <Button disabled={action.busy} onClick={save} type="button">
                  {action.busy ? "Đang lưu…" : "Lưu mẫu"}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      </div>
    </AppLayout>
  );
}
