import "@/styles/hr.css";

import { useRef, useState, type ChangeEvent } from "react";
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "react-toastify";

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
  importCommissionTiers,
  listSalaryTemplates,
  updateSalaryTemplate,
  type CommissionTier,
  type SalaryTemplate,
} from "@/services/hr.service";

type PeriodType = SalaryTemplate["periodType"];
type CommissionType = NonNullable<SalaryTemplate["commissionType"]>;
type RevenueMode = NonNullable<SalaryTemplate["revenueMode"]>;

interface TemplateForm {
  name: string;
  periodType: PeriodType;
  periodStartDay: number;
  periodEndDay: number;
  customFrom: string;
  customTo: string;
  commissionEnabled: boolean;
  commissionType: CommissionType;
  revenueMode: RevenueMode;
  minRevenue: string;
  note: string;
  commissionTiers: CommissionTier[];
}

// Gia tri mac dinh khi tao moi hoac khi nhap bang hoa hong tu Excel.
function emptyForm(): TemplateForm {
  return {
    name: "",
    periodType: "MONTH",
    periodStartDay: 1,
    periodEndDay: 28,
    customFrom: "",
    customTo: "",
    commissionEnabled: false,
    commissionType: "PERSONAL_REVENUE",
    revenueMode: "TOTAL",
    minRevenue: "0",
    note: "",
    commissionTiers: [],
  };
}

function formFromTemplate(template: SalaryTemplate): TemplateForm {
  return {
    name: template.name,
    periodType: template.periodType,
    periodStartDay: template.periodStartDay ?? 1,
    periodEndDay: template.periodEndDay ?? 28,
    customFrom: template.customFrom ?? "",
    customTo: template.customTo ?? "",
    commissionEnabled: template.commissionEnabled,
    commissionType: template.commissionType ?? "PERSONAL_REVENUE",
    revenueMode: template.revenueMode ?? "TOTAL",
    minRevenue: template.minRevenue ?? "0",
    note: template.note ?? "",
    commissionTiers: template.commissionTiers.map((tier) => ({ ...tier })),
  };
}

function periodLabel(template: SalaryTemplate): string {
  return template.periodType === "MONTH"
    ? `Hằng tháng ${template.periodStartDay ?? "?"} – ${template.periodEndDay ?? "?"}`
    : `${template.customFrom ?? "…"} – ${template.customTo ?? "…"}`;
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
  const templates = useLoad(() => listSalaryTemplates(), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SalaryTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);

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
        setForm((current) => ({ ...current, commissionTiers: imported.tiers }));
      } else {
        setEditing(null);
        setForm({ ...emptyForm(), commissionTiers: imported.tiers });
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
    if (
      form.periodType === "MONTH"
      && (form.periodStartDay < 1 || form.periodStartDay > 28 || form.periodEndDay < 1 || form.periodEndDay > 28)
    ) {
      toast.error("Ngày bắt đầu và kết thúc kỳ phải nằm trong khoảng 1 đến 28.");
      return;
    }
    if (form.periodType === "CUSTOM" && (!form.customFrom || !form.customTo)) {
      toast.error("Vui lòng chọn đầy đủ từ ngày và đến ngày cho kỳ tùy chỉnh.");
      return;
    }

    const payload = {
      name: form.name,
      periodType: form.periodType,
      periodStartDay: form.periodType === "MONTH" ? form.periodStartDay : null,
      periodEndDay: form.periodType === "MONTH" ? form.periodEndDay : null,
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
      commissionTiers: form.commissionTiers,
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
    if (!window.confirm(`Xóa mẫu lương "${template.name}"? Mẫu đang được nhân viên sử dụng sẽ không xóa được.`)) {
      return;
    }
    void action.run(async () => {
      await deleteSalaryTemplate(template.id);
      toast.success("Đã xóa mẫu lương.");
      templates.reload();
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

        {(templates.error || action.error) && (
          <Alert variant="destructive">{templates.error || action.error}</Alert>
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
                      <td>{periodLabel(template)}</td>
                      <td>
                        <span className={`hr-chip ${template.commissionEnabled ? "active" : ""}`}>
                          {commissionLabel(template)}
                        </span>
                      </td>
                      <td className="hr-table-num">{template.commissionTiers.length}</td>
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
                <>
                  <div className="hr-field">
                    <label htmlFor="template-period-start">Từ ngày của tháng (1-28)</label>
                    <input
                      className="hr-input"
                      disabled={action.busy}
                      id="template-period-start"
                      max={28}
                      min={1}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          periodStartDay: Number(event.target.value),
                        }))
                      }
                      type="number"
                      value={form.periodStartDay}
                    />
                  </div>
                  <div className="hr-field">
                    <label htmlFor="template-period-end">Đến ngày của tháng (1-28)</label>
                    <input
                      className="hr-input"
                      disabled={action.busy}
                      id="template-period-end"
                      max={28}
                      min={1}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          periodEndDay: Number(event.target.value),
                        }))
                      }
                      type="number"
                      value={form.periodEndDay}
                    />
                  </div>
                </>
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
                      {form.revenueMode === "ABOVE_MIN" && (
                        <div className="hr-field hr-field-full">
                          <label htmlFor="template-min-revenue">Doanh thu tối thiểu (VND)</label>
                          <input
                            className="hr-input"
                            disabled={action.busy}
                            id="template-min-revenue"
                            inputMode="decimal"
                            onChange={(event) =>
                              setForm((current) => ({ ...current, minRevenue: event.target.value }))
                            }
                            type="text"
                            value={form.minRevenue}
                          />
                          <p className="hr-hint">Chỉ phần doanh thu vượt mức này mới được tính hoa hồng.</p>
                        </div>
                      )}
                    </>
                  )}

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
