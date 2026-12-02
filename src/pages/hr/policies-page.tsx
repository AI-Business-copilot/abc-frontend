import "@/styles/hr.css";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";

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

  const openAllowanceForm = (item?: Allowance) => {
    setEditingAllowance(item ?? null);
    setAllowanceForm(item
      ? { name: item.name, amountType: item.amountType, amount: item.amount, applyMode: item.applyMode, isActive: item.isActive }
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
        conditionType: item.conditionType,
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
      applyMode: allowanceForm.applyMode,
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
    if (deductionForm.conditionType === "PER_MINUTES") {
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
      conditionType: deductionForm.conditionType,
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
    if (!canManage || !window.confirm(`Xóa phụ cấp "${item.name}"?`)) return;
    void action.run(async () => {
      await deleteAllowance(item.id);
      toast.success("Đã xóa phụ cấp.");
      reloadAll();
    });
  };

  const removeDeduction = (item: Deduction) => {
    if (!canManage || !window.confirm(`Xóa giảm trừ "${item.name}"?`)) return;
    void action.run(async () => {
      await deleteDeduction(item.id);
      toast.success("Đã xóa giảm trừ.");
      reloadAll();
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
            <p className="hr-subtitle">Quản lý phụ cấp và giảm trừ dùng để tính lương. Chính sách chỉ áp dụng cho nhân viên đã được gắn trong thiết lập lương.</p>
          </div>
          <div className="hr-head-actions">
            {canManage && (
              <Button onClick={() => tab === "allowance" ? openAllowanceForm() : openDeductionForm()} type="button">
                <Plus size={16} /> {tab === "allowance" ? "Thêm phụ cấp" : "Thêm giảm trừ"}
              </Button>
            )}
          </div>
        </header>

        {!canManage && <Alert>Bạn chỉ có quyen xem chính sách lương. Liên hệ quản lý để thêm, sửa hoặc xóa.</Alert>}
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
            Phụ cấp FIXED được cộng một lần theo kỳ, PER_DAY nhân với số ngày công. Giảm trừ ONCE áp dụng mỗi lần ghi nhận, PER_MINUTES tính theo số khoảng phút vượt quá.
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
                        <td><span className="hr-chip">{item.applyMode === "FIXED" ? "Mỗi kỳ" : "Mỗi ngày công"}</span></td>
                        <td><span className={`hr-chip ${item.isActive ? "active" : "warn"}`}>{item.isActive ? "Đang áp dụng" : "Ngưng"}</span></td>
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
                        <td>{item.conditionType === "PER_MINUTES" ? `Mỗi ${item.intervalMinutes ?? 0} phút` : "Mỗi lần"}</td>
                        <td><span className={`hr-chip ${item.isActive ? "active" : "warn"}`}>{item.isActive ? "Đang áp dụng" : "Ngưng"}</span></td>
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
                <select className="hr-select" id="hr-allowance-type" onChange={(event) => setAllowanceForm({ ...allowanceForm, amountType: event.target.value as AmountType })} value={allowanceForm.amountType}>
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
                <select className="hr-select" id="hr-allowance-mode" onChange={(event) => setAllowanceForm({ ...allowanceForm, applyMode: event.target.value as ApplyMode })} value={allowanceForm.applyMode}>
                  <option value="FIXED">Cố định mỗi kỳ</option>
                  <option value="PER_DAY">Nhân theo ngày công</option>
                </select>
              </div>
              <label className="hr-check">
                <input checked={allowanceForm.isActive} onChange={(event) => setAllowanceForm({ ...allowanceForm, isActive: event.target.checked })} type="checkbox" />
                Đang áp dụng
              </label>
            </div>
            <p className="hr-hint">FIXED cộng đúng một lần trong kỳ; PER_DAY nhân giá trị với tổng ngày công, kể cả ngày lễ được tính lương.</p>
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
                <select className="hr-select" id="hr-deduction-reason" onChange={(event) => setDeductionForm({ ...deductionForm, reasonType: event.target.value as ReasonType })} value={deductionForm.reasonType}>
                  <option value="LATE">Đi muộn</option>
                  <option value="EARLY">Về sớm</option>
                  <option value="FIXED">Cố định</option>
                </select>
              </div>
              <div className="hr-field">
                <label>Điều kiện trừ</label>
                <div className="hr-pill-group">
                  <button aria-pressed={deductionForm.conditionType === "ONCE"} className="hr-pill" onClick={() => setDeductionForm({ ...deductionForm, conditionType: "ONCE" })} type="button">Mỗi lần</button>
                  <button aria-pressed={deductionForm.conditionType === "PER_MINUTES"} className="hr-pill" onClick={() => setDeductionForm({ ...deductionForm, conditionType: "PER_MINUTES" })} type="button">Theo số phút</button>
                </div>
              </div>
              {deductionForm.conditionType === "PER_MINUTES" && (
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
            <p className="hr-hint">ONCE trừ đúng một lần mỗi lần ghi nhận; PER_MINUTES tự nhân số tiền cho số khoảng phút vượt quá.</p>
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
