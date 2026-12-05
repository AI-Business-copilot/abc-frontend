import "@/styles/hr.css";

import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "react-toastify";

import { useConfirm } from "@/components/common/confirm-provider";
import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { money, useAction, useLoad } from "@/pages/purchases/shared";
import {
  createAllowance,
  createDeduction,
  deleteAllowance,
  deleteDeduction,
  downloadAllowanceTemplate,
  downloadDeductionTemplate,
  importAllowances,
  importDeductions,
  listAllowances,
  listDeductions,
  updateAllowance,
  updateDeduction,
  type Allowance,
  type Deduction,
} from "@/services/hr.service";

type AmountType = "AMOUNT" | "PERCENT";
type ApplyMode = "FIXED" | "PER_DAY";
type ReasonType = "LATE" | "EARLY" | "FIXED";
type ConditionType = "ONCE" | "PER_MINUTES";
type PolicyTab = "allowance" | "deduction";

interface AllowanceForm {
  name: string;
  amountType: AmountType;
  amount: string;
  applyMode: ApplyMode;
  isActive: boolean;
}

interface DeductionForm {
  name: string;
  amountType: AmountType;
  amount: string;
  reasonType: ReasonType;
  conditionType: ConditionType;
  intervalMinutes: string;
  isActive: boolean;
}

const emptyAllowanceForm: AllowanceForm = {
  name: "",
  amountType: "AMOUNT",
  amount: "",
  applyMode: "FIXED",
  isActive: true,
};

const emptyDeductionForm: DeductionForm = {
  name: "",
  amountType: "AMOUNT",
  amount: "",
  reasonType: "FIXED",
  conditionType: "ONCE",
  intervalMinutes: "",
  isActive: true,
};

const reasonLabels: Record<ReasonType, string> = {
  LATE: "Đi muộn",
  EARLY: "Về sớm",
  FIXED: "Cố định",
};

// Backend chi nhap so thap phan toi da 2 le, gioi han theo don vi tien hoac phan tram.
function validAmount(value: string, amountType: AmountType): string {
  const raw = value.trim();
  const max = amountType === "PERCENT" ? 100 : 1_000_000_000;
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) > max) {
    throw new Error(`Giá trị phải là số thập phân hợp lệ, không vượt quá ${max}${amountType === "PERCENT" ? "%" : " đồng"}.`);
  }
  return raw;
}

function displayAmount(amountType: AmountType, amount: string) {
  return amountType === "PERCENT" ? `${amount}%` : money(amount);
}

export function PoliciesPage() {
  const { can } = usePermissions();
  const canManage = can("payroll.manage");
  const action = useAction((message) => toast.error(message));
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);

  // Tai ca hai danh sach khi vao trang va lam moi ca hai sau moi thao tac ghi.
  const allowances = useLoad(() => listAllowances(), []);
  const deductions = useLoad(() => listDeductions(), []);

  const [tab, setTab] = useState<PolicyTab>("allowance");
  const [search, setSearch] = useState("");
  const [allowanceFormOpen, setAllowanceFormOpen] = useState(false);
  const [deductionFormOpen, setDeductionFormOpen] = useState(false);
  const [editingAllowance, setEditingAllowance] = useState<Allowance | null>(null);
  const [editingDeduction, setEditingDeduction] = useState<Deduction | null>(null);
  const [allowanceForm, setAllowanceForm] = useState<AllowanceForm>(emptyAllowanceForm);
  const [deductionForm, setDeductionForm] = useState<DeductionForm>(emptyDeductionForm);

  const reloadAll = () => {
    allowances.reload();
    deductions.reload();
  };

  const downloadPolicyTemplate = () => {
    void action.run(async () => {
      await (tab === "allowance" ? downloadAllowanceTemplate() : downloadDeductionTemplate());
      toast.success("Đã tải file mẫu Excel.");
    });
  };

  const importPolicies = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canManage) return;
    void action.run(async () => {
      const result = tab === "allowance"
        ? await importAllowances(file)
        : await importDeductions(file);
      toast.success(
        `Đã nhập Excel: tạo mới ${result.created}, cập nhật ${result.updated} chính sách.`,
      );
      if (result.errors.length) {
        const preview = result.errors.slice(0, 3)
          .map((item) => `dòng ${item.row}: ${item.message}`)
          .join("; ");
        toast.warning(`${result.errors.length} dòng lỗi, bỏ qua. ${preview}`);
      }
      reloadAll();
    });
  };

  const openAllowanceForm = (item?: Allowance) => {
    setEditingAllowance(item ?? null);
    setAllowanceForm(item
      ? {
        name: item.name,
        amountType: item.amountType,
        amount: item.amount,
        applyMode: item.amountType === "PERCENT" ? "FIXED" : item.applyMode,
        isActive: item.isActive,
      }
      : { ...emptyAllowanceForm });
    setAllowanceFormOpen(true);
  };

  const openDeductionForm = (item?: Deduction) => {
    setEditingDeduction(item ?? null);
    setDeductionForm(item
      ? {
        name: item.name,
        amountType: item.amountType,
        amount: item.amount,
        reasonType: item.reasonType,
        conditionType: item.reasonType === "FIXED" ? "ONCE" : item.conditionType,
        intervalMinutes: item.intervalMinutes === null ? "" : String(item.intervalMinutes),
        isActive: item.isActive,
      }
      : { ...emptyDeductionForm });
    setDeductionFormOpen(true);
  };

  const saveAllowance = () => action.run(async () => {
    if (!canManage) return;
    const name = allowanceForm.name.trim();
    if (!name) throw new Error("Nhập tên phụ cấp.");
    const payload = {
      name,
      amountType: allowanceForm.amountType,
      amount: validAmount(allowanceForm.amount, allowanceForm.amountType),
      applyMode: allowanceForm.amountType === "PERCENT" ? "FIXED" : allowanceForm.applyMode,
      isActive: allowanceForm.isActive,
    };
    if (editingAllowance) await updateAllowance(editingAllowance.id, payload);
    else await createAllowance(payload);
    toast.success(editingAllowance ? "Đã cập nhật phụ cấp." : "Đã thêm phụ cấp.");
    setAllowanceFormOpen(false);
    setEditingAllowance(null);
    reloadAll();
  });

  const saveDeduction = () => action.run(async () => {
    if (!canManage) return;
    const name = deductionForm.name.trim();
    if (!name) throw new Error("Nhập tên giảm trừ.");
    let intervalMinutes: number | null = null;
    if (deductionForm.reasonType !== "FIXED" && deductionForm.conditionType === "PER_MINUTES") {
      intervalMinutes = Number(deductionForm.intervalMinutes);
      if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 480) {
        throw new Error("Số phút mỗi lần trừ phải là số nguyên từ 1 đến 480.");
      }
    }
    const payload = {
      name,
      amountType: deductionForm.amountType,
      amount: validAmount(deductionForm.amount, deductionForm.amountType),
      reasonType: deductionForm.reasonType,
      conditionType: deductionForm.reasonType === "FIXED" ? "ONCE" : deductionForm.conditionType,
      intervalMinutes,
      isActive: deductionForm.isActive,
    };
    if (editingDeduction) await updateDeduction(editingDeduction.id, payload);
    else await createDeduction(payload);
    toast.success(editingDeduction ? "Đã cập nhật giảm trừ." : "Đã thêm giảm trừ.");
    setDeductionFormOpen(false);
    setEditingDeduction(null);
    reloadAll();
  });

  const removeAllowance = (item: Allowance) => {
    if (!canManage) return;
    void confirm({
      title: "Xóa phụ cấp",
      message: `Bạn có chắc muốn xóa phụ cấp "${item.name}"? Nhân viên đang dùng phụ cấp này sẽ không còn khoản cộng đó.`,
      confirmLabel: "Xóa phụ cấp",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteAllowance(item.id);
        toast.success("Đã xóa phụ cấp.");
        reloadAll();
      });
    });
  };

  const removeDeduction = (item: Deduction) => {
    if (!canManage) return;
    void confirm({
      title: "Xóa giảm trừ",
      message: `Bạn có chắc muốn xóa giảm trừ "${item.name}"? Nhân viên đang dùng giảm trừ này sẽ không còn khoản trừ đó.`,
      confirmLabel: "Xóa giảm trừ",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteDeduction(item.id);
        toast.success("Đã xóa giảm trừ.");
        reloadAll();
      });
    });
  };

  // Loc theo ten tren tung tab de tim nhanh khi co nhieu chinh sach.
  const needle = search.trim().toLocaleLowerCase("vi");
  const shownAllowances = (allowances.data?.allowances ?? []).filter((item) =>
    item.name.toLocaleLowerCase("vi").includes(needle));
  const shownDeductions = (deductions.data?.deductions ?? []).filter((item) =>
    item.name.toLocaleLowerCase("vi").includes(needle));
  const error = action.error || allowances.error || deductions.error;

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow">NHÂN SỰ · CẤU HÌNH LƯƠNG</span>
            <h1>Chính sách lương</h1>
            <p className="hr-subtitle">Quản lý phụ cấp và giảm trừ dùng để tính lương. Chính sách chỉ áp dụng cho nhân viên được chọn ở trang Lương nhân viên.</p>
          </div>
          <div className="hr-head-actions">
            <Button disabled={action.busy} onClick={downloadPolicyTemplate} type="button" variant="outline">
              <Download size={16} /> Mẫu Excel
            </Button>
            {canManage && (
              <>
                <Button
                  disabled={action.busy}
                  onClick={() => fileInput.current?.click()}
                  type="button"
                  variant="outline"
                >
                  <Upload size={16} /> Import Excel
                </Button>
                <Button
                  disabled={action.busy}
                  onClick={() => tab === "allowance" ? openAllowanceForm() : openDeductionForm()}
                  type="button"
                >
                  <Plus size={16} /> {tab === "allowance" ? "Thêm phụ cấp" : "Thêm giảm trừ"}
                </Button>
              </>
            )}
          </div>
        </header>

        <input
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hr-input"
          hidden
          onChange={importPolicies}
          ref={fileInput}
          type="file"
        />

        {!canManage && <Alert>Bạn chỉ có quyền xem chính sách lương. Liên hệ quản lý để thêm, sửa hoặc xóa.</Alert>}
        {error && <Alert variant="destructive">{error}</Alert>}

        <div className="hr-tabs" role="tablist">
          <button
            aria-current={tab === "allowance" ? "page" : undefined}
            className="hr-tab"
            onClick={() => setTab("allowance")}
            type="button"
          >
            Phụ cấp
          </button>
          <button
            aria-current={tab === "deduction" ? "page" : undefined}
            className="hr-tab"
            onClick={() => setTab("deduction")}
            type="button"
          >
            Giảm trừ
          </button>
        </div>

        <section className="hr-panel">
          <h2 className="hr-panel-title">{tab === "allowance" ? "Danh sách phụ cấp" : "Danh sách giảm trừ"}</h2>
          <p className="hr-panel-note">
            Phụ cấp cố định được cộng một lần mỗi kỳ; phụ cấp theo ngày công nhân với số ngày công.
            Giảm trừ cố định trừ một lần mỗi kỳ; giảm trừ đi muộn/về sớm trừ mỗi lần vi phạm hoặc theo số khoảng phút vượt.
          </p>
          <p className="hr-panel-note">
            {tab === "allowance"
              ? "File Excel gồm: Tên phụ cấp, Đơn vị (Tiền/Phần trăm), Giá trị, Cách áp dụng (Cố định/Theo ngày công), Đang áp dụng (Có/Không)."
              : "File Excel gồm: Tên giảm trừ, Đơn vị (Tiền/Phần trăm), Giá trị, Loại vi phạm (Đi muộn/Về sớm/Cố định), Điều kiện (Mỗi lần vi phạm/Theo số phút vượt), Số phút mỗi lần trừ, Đang áp dụng (Có/Không)."}
          </p>

          <div className="hr-toolbar">
            <input
              className="hr-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm theo tên chính sách…"
              type="search"
              value={search}
            />
            <span className="hr-panel-note">Đơn vị % được tính trên lương cơ bản; đơn vị tiền là số tiền cố định.</span>
          </div>

          {tab === "allowance" && (
            shownAllowances.length ? (
              <div className="hr-table-wrap">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th>Tên phụ cấp</th>
                      <th>Đơn vị</th>
                      <th className="hr-table-num">Giá trị</th>
                      <th>Áp dụng</th>
                      <th>Trạng thái</th>
                      <th className="hr-table-num">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownAllowances.map((item) => (
                      <tr key={item.id}>
                        <td className="hr-cell-main">{item.name}</td>
                        <td>{item.amountType === "PERCENT" ? "Phần trăm" : "Tiền cố định"}</td>
                        <td className="hr-table-num">{displayAmount(item.amountType, item.amount)}</td>
                        <td>
                          <span className="hr-chip">
                            {item.amountType === "PERCENT" || item.applyMode === "FIXED" ? "Mỗi kỳ" : "Mỗi ngày công"}
                          </span>
                        </td>
                        <td><span className={`hr-chip ${item.isActive ? "active" : "warn"}`}>{item.isActive ? "Đang áp dụng" : "Ngừng áp dụng"}</span></td>
                        <td>
                          <div className="hr-actions-row">
                            {canManage && (
                              <>
                                <button aria-label={`Sửa phụ cấp ${item.name}`} className="hr-icon-btn" onClick={() => openAllowanceForm(item)} type="button"><Pencil size={15} /></button>
                                <button aria-label={`Xóa phụ cấp ${item.name}`} className="hr-icon-btn danger" onClick={() => removeAllowance(item)} type="button"><Trash2 size={15} /></button>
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
                <strong>{allowances.loading ? "Đang tải phụ cấp…" : "Chưa có phụ cấp"}</strong>
                <p>{canManage ? "Bấm “Thêm phụ cấp” để tạo phụ cấp đầu tiên." : "Chưa có phụ cấp nào được thiết lập."}</p>
              </div>
            )
          )}

          {tab === "deduction" && (
            shownDeductions.length ? (
              <div className="hr-table-wrap">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th>Tên giảm trừ</th>
                      <th>Đơn vị</th>
                      <th className="hr-table-num">Giá trị</th>
                      <th>Loại vi phạm</th>
                      <th>Điều kiện</th>
                      <th>Trạng thái</th>
                      <th className="hr-table-num">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownDeductions.map((item) => (
                      <tr key={item.id}>
                        <td className="hr-cell-main">{item.name}</td>
                        <td>{item.amountType === "PERCENT" ? "Phần trăm" : "Tiền cố định"}</td>
                        <td className="hr-table-num">{displayAmount(item.amountType, item.amount)}</td>
                        <td><span className="hr-chip">{reasonLabels[item.reasonType]}</span></td>
                        <td>
                          {item.reasonType === "FIXED"
                            ? "Mỗi kỳ"
                            : item.conditionType === "PER_MINUTES"
                              ? `Mỗi ${item.intervalMinutes ?? 0} phút vượt`
                              : "Mỗi lần vi phạm"}
                        </td>
                        <td><span className={`hr-chip ${item.isActive ? "active" : "warn"}`}>{item.isActive ? "Đang áp dụng" : "Ngừng áp dụng"}</span></td>
                        <td>
                          <div className="hr-actions-row">
                            {canManage && (
                              <>
                                <button aria-label={`Sửa giảm trừ ${item.name}`} className="hr-icon-btn" onClick={() => openDeductionForm(item)} type="button"><Pencil size={15} /></button>
                                <button aria-label={`Xóa giảm trừ ${item.name}`} className="hr-icon-btn danger" onClick={() => removeDeduction(item)} type="button"><Trash2 size={15} /></button>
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
                <strong>{deductions.loading ? "Đang tải giảm trừ…" : "Chưa có giảm trừ"}</strong>
                <p>{canManage ? "Bấm “Thêm giảm trừ” để tạo giảm trừ đầu tiên." : "Chưa có giảm trừ nào được thiết lập."}</p>
              </div>
            )
          )}
        </section>

        <Modal
          open={allowanceFormOpen}
          onClose={() => { setAllowanceFormOpen(false); setEditingAllowance(null); }}
          size="wide"
          title={editingAllowance ? "Sửa phụ cấp" : "Thêm phụ cấp"}
        >
          <div className="hr-modal-body">
            <div className="hr-form-grid">
              <div className="hr-field hr-field-full">
                <label htmlFor="hr-allowance-name">Tên phụ cấp</label>
                <input className="hr-input" id="hr-allowance-name" maxLength={150} onChange={(event) => setAllowanceForm({ ...allowanceForm, name: event.target.value })} value={allowanceForm.name} />
              </div>
              <div className="hr-field">
                <label htmlFor="hr-allowance-type">Đơn vị</label>
                <select
                  className="hr-select"
                  id="hr-allowance-type"
                  onChange={(event) => {
                    const amountType = event.target.value as AmountType;
                    setAllowanceForm({
                      ...allowanceForm,
                      amountType,
                      applyMode: amountType === "PERCENT" ? "FIXED" : allowanceForm.applyMode,
                    });
                  }}
                  value={allowanceForm.amountType}
                >
                  <option value="AMOUNT">Tiền cố định</option>
                  <option value="PERCENT">Phần trăm lương cơ bản</option>
                </select>
              </div>
              <div className="hr-field">
                <label htmlFor="hr-allowance-amount">Giá trị</label>
                <input
                  className="hr-input"
                  id="hr-allowance-amount"
                  inputMode="decimal"
                  onChange={(event) => setAllowanceForm({ ...allowanceForm, amount: event.target.value })}
                  placeholder={allowanceForm.amountType === "PERCENT" ? "0 - 100" : "100000.00"}
                  value={allowanceForm.amount}
                />
                <span className="hr-hint">Nhập số thập phân tối đa 2 chữ số, dùng dấu chấm.</span>
              </div>
              <div className="hr-field">
                <label htmlFor="hr-allowance-mode">Cách áp dụng</label>
                <select
                  className="hr-select"
                  disabled={allowanceForm.amountType === "PERCENT"}
                  id="hr-allowance-mode"
                  onChange={(event) => setAllowanceForm({ ...allowanceForm, applyMode: event.target.value as ApplyMode })}
                  value={allowanceForm.applyMode}
                >
                  <option value="FIXED">Cố định mỗi kỳ</option>
                  <option value="PER_DAY">Nhân theo ngày công</option>
                </select>
                {allowanceForm.amountType === "PERCENT" && (
                  <span className="hr-hint">Phần trăm luôn tính một lần trên lương cơ bản trong kỳ.</span>
                )}
              </div>
              <label className="hr-check">
                <input checked={allowanceForm.isActive} onChange={(event) => setAllowanceForm({ ...allowanceForm, isActive: event.target.checked })} type="checkbox" />
                Đang áp dụng
              </label>
            </div>
            <p className="hr-hint">
              Phụ cấp cố định cộng một lần mỗi kỳ; phụ cấp theo ngày công nhân với số ngày công thực tế.
              Khoản phần trăm luôn tính một lần trên lương cơ bản.
            </p>
            <div className="hr-modal-footer">
              <Button onClick={() => { setAllowanceFormOpen(false); setEditingAllowance(null); }} type="button" variant="outline">Hủy</Button>
              <Button disabled={action.busy} onClick={() => void saveAllowance()} type="button">{action.busy ? "Đang lưu…" : "Lưu phụ cấp"}</Button>
            </div>
          </div>
        </Modal>

        <Modal
          open={deductionFormOpen}
          onClose={() => { setDeductionFormOpen(false); setEditingDeduction(null); }}
          size="wide"
          title={editingDeduction ? "Sửa giảm trừ" : "Thêm giảm trừ"}
        >
          <div className="hr-modal-body">
            <div className="hr-form-grid">
              <div className="hr-field hr-field-full">
                <label htmlFor="hr-deduction-name">Tên giảm trừ</label>
                <input className="hr-input" id="hr-deduction-name" maxLength={150} onChange={(event) => setDeductionForm({ ...deductionForm, name: event.target.value })} value={deductionForm.name} />
              </div>
              <div className="hr-field">
                <label htmlFor="hr-deduction-type">Đơn vị</label>
                <select className="hr-select" id="hr-deduction-type" onChange={(event) => setDeductionForm({ ...deductionForm, amountType: event.target.value as AmountType })} value={deductionForm.amountType}>
                  <option value="AMOUNT">Tiền cố định</option>
                  <option value="PERCENT">Phần trăm lương cơ bản</option>
                </select>
              </div>
              <div className="hr-field">
                <label htmlFor="hr-deduction-amount">Giá trị</label>
                <input
                  className="hr-input"
                  id="hr-deduction-amount"
                  inputMode="decimal"
                  onChange={(event) => setDeductionForm({ ...deductionForm, amount: event.target.value })}
                  placeholder={deductionForm.amountType === "PERCENT" ? "0 - 100" : "50000.00"}
                  value={deductionForm.amount}
                />
              </div>
              <div className="hr-field">
                <label htmlFor="hr-deduction-reason">Loại vi phạm</label>
                <select
                  className="hr-select"
                  id="hr-deduction-reason"
                  onChange={(event) => {
                    const reasonType = event.target.value as ReasonType;
                    setDeductionForm({
                      ...deductionForm,
                      reasonType,
                      conditionType: reasonType === "FIXED" ? "ONCE" : deductionForm.conditionType,
                    });
                  }}
                  value={deductionForm.reasonType}
                >
                  <option value="LATE">Đi muộn</option>
                  <option value="EARLY">Về sớm</option>
                  <option value="FIXED">Cố định</option>
                </select>
              </div>
              {deductionForm.reasonType === "FIXED" ? (
                <div className="hr-field">
                  <span className="hr-label">Điều kiện trừ</span>
                  <div className="hr-input">Một lần mỗi kỳ lương</div>
                </div>
              ) : (
                <div className="hr-field">
                  <span className="hr-label">Điều kiện trừ</span>
                  <div className="hr-pill-group">
                    <button aria-pressed={deductionForm.conditionType === "ONCE"} className="hr-pill" onClick={() => setDeductionForm({ ...deductionForm, conditionType: "ONCE" })} type="button">Mỗi lần vi phạm</button>
                    <button aria-pressed={deductionForm.conditionType === "PER_MINUTES"} className="hr-pill" onClick={() => setDeductionForm({ ...deductionForm, conditionType: "PER_MINUTES" })} type="button">Theo số phút vượt</button>
                  </div>
                </div>
              )}
              {deductionForm.reasonType !== "FIXED" && deductionForm.conditionType === "PER_MINUTES" && (
                <div className="hr-field">
                  <label htmlFor="hr-deduction-interval">Số phút mỗi lần trừ</label>
                  <input
                    className="hr-input"
                    id="hr-deduction-interval"
                    inputMode="numeric"
                    onChange={(event) => setDeductionForm({ ...deductionForm, intervalMinutes: event.target.value })}
                    value={deductionForm.intervalMinutes}
                  />
                  <span className="hr-hint">Bắt buộc, từ 1 đến 480 phút.</span>
                </div>
              )}
              <label className="hr-check">
                <input checked={deductionForm.isActive} onChange={(event) => setDeductionForm({ ...deductionForm, isActive: event.target.checked })} type="checkbox" />
                Đang áp dụng
              </label>
            </div>
            <p className="hr-hint">
              Giảm trừ cố định trừ một lần mỗi kỳ. Giảm trừ đi muộn/về sớm trừ mỗi lần vi phạm
              hoặc tự nhân số tiền cho số khoảng phút vượt quá.
            </p>
            <div className="hr-modal-footer">
              <Button onClick={() => { setDeductionFormOpen(false); setEditingDeduction(null); }} type="button" variant="outline">Hủy</Button>
              <Button disabled={action.busy} onClick={() => void saveDeduction()} type="button">{action.busy ? "Đang lưu…" : "Lưu giảm trừ"}</Button>
            </div>
          </div>
        </Modal>
      </div>
    </AppLayout>
  );
}
