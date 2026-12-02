import "@/styles/hr.css";

import { useEffect, useRef, useState } from "react";
import { Download, Pencil, Plus, RefreshCw, Trash2, Upload, Users } from "lucide-react";
import { toast } from "react-toastify";

import { useConfirm } from "@/components/common/confirm-provider";
import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { date, useAction, useLoad } from "@/pages/purchases/shared";
import {
  createEmployee,
  deleteEmployee,
  downloadEmployeeTemplate,
  importEmployees,
  listEmployees,
  syncEmployees,
  updateEmployee,
  type Employee,
} from "@/services/hr.service";

type StatusFilter = "ALL" | Employee["status"];
type ImportSummary = {
  created: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
};

const statusLabel: Record<Employee["status"], string> = {
  ACTIVE: "Đang làm việc",
  INACTIVE: "Ngừng làm việc",
};

const PHONE_PREFIXES = new Set([
  "032", "033", "034", "035", "036", "037", "038", "039", "086", "096", "097", "098",
  "081", "082", "083", "084", "085", "088", "091", "094",
  "070", "076", "077", "078", "079", "089", "090", "093",
  "052", "056", "058", "092", "059", "099",
]);

/** Validate nhanh truoc khi goi API de nguoi dung thay loi ngay tren form. */
function validateEmployee(fullName: string, phone: string, email: string): string | null {
  const name = fullName.trim().replace(/\s+/g, " ");
  if (!name || !/^[\p{L}]+( [\p{L}]+)*$/u.test(name)) {
    return "Họ tên chỉ được chứa chữ cái và dấu cách.";
  }
  const digits = phone.replace(/\D/g, "");
  if (!/^\d{10}$/.test(digits) || !PHONE_PREFIXES.has(digits.slice(0, 3))) {
    return "Số điện thoại phải có đúng 10 chữ số và đầu số hợp lệ.";
  }
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
    return "Email phải chứa “@” và đúng định dạng.";
  }
  return null;
}

export function EmployeesPage() {
  const { can } = usePermissions();
  const canRead = can("employees.read");
  const canManage = can("employees.manage");
  const action = useAction((message) => toast.error(message));
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const result = useLoad(
    () => listEmployees(search, status === "ALL" ? "" : status),
    [search, status],
  );
  // Thong ke luon tinh tren toan bo ho so, khong phu thuoc vao tim kiem/trang thai dang loc.
  const allResult = useLoad(() => listEmployees("", ""), []);
  const employees = result.data?.employees ?? [];
  const allEmployees = allResult.data?.employees ?? [];
  const activeCount = allEmployees.filter((item) => item.status === "ACTIVE").length;

  useEffect(() => {
    if (!summary) return;
    const timer = window.setTimeout(() => setSummary(null), 6000);
    return () => window.clearTimeout(timer);
  }, [summary]);

  useEffect(() => {
    if (!canManage) return;
    // Dong bo thanh vien da duoc moi thanh ho so nhan vien ngay khi mo trang.
    void syncEmployees()
      .then(() => { result.reload(); allResult.reload(); })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeEditor = () => {
    setCreating(false);
    setEditing(null);
  };

  const downloadTemplate = () => void action.run(async () => {
    await downloadEmployeeTemplate();
    toast.success("Đã tải file mẫu nhân viên.");
  });

  const handleImport = (file: File | undefined) => {
    if (!file) return;
    setSummary(null);
    void action.run(async () => {
      const data = await importEmployees(file);
      setSummary({ created: data.created, skipped: data.skipped, errors: data.errors });
      toast.success(`Đã nhập ${data.created} nhân viên từ ${file.name}.`);
      result.reload();
      allResult.reload();
    });
  };

  // doi trang thai truc tiep tren bang thong qua cap nhat ho so.
  const changeStatus = (employee: Employee, nextStatus: Employee["status"]) => {
    if (!canManage || employee.status === nextStatus) return;
    void action.run(async () => {
      await updateEmployee(employee.id, { status: nextStatus });
      toast.success("Đã cập nhật trạng thái nhân viên.");
      result.reload();
      allResult.reload();
    });
  };

  const removeEmployee = (employee: Employee) => {
    void confirm({
      title: "Xóa nhân viên",
      message: `Bạn có chắc muốn xóa hồ sơ của "${employee.fullName}"? Thao tác này không thể khôi phục.`,
      confirmLabel: "Xóa nhân viên",
      variant: "destructive",
    }).then((approved) => {
      if (!approved) return;
      void action.run(async () => {
        await deleteEmployee(employee.id);
        toast.success("Đã xóa nhân viên.");
        result.reload();
        allResult.reload();
      });
    });
  };

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <span className="hr-eyebrow"><Users size={15} /> HỒ SƠ NHÂN VIÊN</span>
            <h1>Nhân viên</h1>
            <p className="hr-subtitle">Quản lý hồ sơ nhân viên, trạng thái làm việc và nhập danh sách từ file Excel.</p>
          </div>
          <div className="hr-head-actions">
            <Button disabled={action.busy} onClick={() => { result.reload(); allResult.reload(); }} type="button" variant="outline">
              <RefreshCw size={15} /> Làm mới
            </Button>
            {canRead && (
              <Button disabled={action.busy} onClick={downloadTemplate} type="button" variant="outline">
                <Download size={15} /> Tải file mẫu
              </Button>
            )}
            {canManage && (
              <Button disabled={action.busy} onClick={() => { setEditing(null); setCreating(true); }} type="button">
                <Plus size={15} /> Thêm nhân viên
              </Button>
            )}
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

        <div className="hr-stats">
          <div className="hr-stat">
            <span className="hr-stat-label">Tổng nhân viên</span>
            <div className="hr-stat-value">{allEmployees.length}</div>
          </div>
          <div className="hr-stat">
            <span className="hr-stat-label">Đang làm việc</span>
            <div className="hr-stat-value positive">{activeCount}</div>
          </div>
          <div className="hr-stat">
            <span className="hr-stat-label">Ngừng làm việc</span>
            <div className="hr-stat-value">{allEmployees.length - activeCount}</div>
          </div>
        </div>

        <div className="hr-toolbar">
          <div className="hr-toolbar-group">
            <input
              aria-label="Tìm nhân viên"
              className="hr-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm mã, tên, điện thoại hoặc email…"
              type="search"
              value={search}
            />
            <span className="hr-toolbar-label">Trạng thái</span>
            <span className="hr-chip">
              <select
                aria-label="Lọc theo trạng thái"
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
                value={status}
              >
                <option value="ALL">Tất cả</option>
                <option value="ACTIVE">Đang làm việc</option>
                <option value="INACTIVE">Ngừng làm việc</option>
              </select>
            </span>
          </div>
          {canManage && (
            <div className="hr-toolbar-group">
              <input
                accept=".xlsx,.xls"
                hidden
                onChange={(event) => {
                  handleImport(event.target.files?.[0]);
                  event.target.value = "";
                }}
                ref={fileRef}
                type="file"
              />
              <Button disabled={action.busy} onClick={() => fileRef.current?.click()} type="button" variant="outline">
                <Upload size={15} /> Nhập Excel
              </Button>
            </div>
          )}
        </div>

        {result.loading && (
          <div className="hr-empty"><strong>Đang tải danh sách nhân viên…</strong></div>
        )}

        {!result.loading && (
          <div className="hr-table-wrap">
            <table className="hr-table">
              <thead>
                <tr>
                  <th>Mã nhân viên</th>
                  <th>Họ tên</th>
                  <th>Điện thoại</th>
                  <th>Email</th>
                  <th>Trạng thái</th>
                  <th>Ngày tạo</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {employees.map((employee) => (
                  <tr key={employee.id}>
                    <td>{employee.code}</td>
                    <td className="hr-cell-main">{employee.fullName}</td>
                    <td>{employee.phone ?? "—"}</td>
                    <td>{employee.email ?? "—"}</td>
                    <td>
                      {canManage ? (
                        <span className={`hr-chip ${employee.status === "ACTIVE" ? "active" : "warn"}`}>
                          <select
                            aria-label={`Trạng thái của ${employee.fullName}`}
                            disabled={action.busy}
                            onChange={(event) => changeStatus(employee, event.target.value as Employee["status"])}
                            value={employee.status}
                          >
                            <option value="ACTIVE">{statusLabel.ACTIVE}</option>
                            <option value="INACTIVE">{statusLabel.INACTIVE}</option>
                          </select>
                        </span>
                      ) : (
                        <span className={`hr-chip ${employee.status === "ACTIVE" ? "active" : "warn"}`}>
                          {statusLabel[employee.status]}
                        </span>
                      )}
                    </td>
                    <td>{date(employee.createdAt)}</td>
                    {canManage && (
                      <td>
                        <div className="hr-actions-row">
                          <button
                            aria-label={`Sửa ${employee.fullName}`}
                            className="hr-icon-btn"
                            disabled={action.busy}
                            onClick={() => setEditing(employee)}
                            title="Sửa hồ sơ"
                            type="button"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            aria-label={`Xóa ${employee.fullName}`}
                            className="hr-icon-btn danger"
                            disabled={action.busy}
                            onClick={() => removeEmployee(employee)}
                            title="Xóa nhân viên"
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
            {!employees.length && (
              <div className="hr-empty">
                <strong>Chưa có nhân viên phù hợp</strong>
                <p>Thêm hồ sơ mới, đổi từ khóa tìm kiếm hoặc nhập danh sách từ file Excel.</p>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal onClose={closeEditor} open={creating || editing !== null} title={editing ? "Cập nhật nhân viên" : "Thêm nhân viên"}>
        {(creating || editing) && (
          <EmployeeEditor
            employee={editing ?? undefined}
            onClose={closeEditor}
            onSaved={() => { closeEditor(); result.reload(); allResult.reload(); }}
          />
        )}
      </Modal>
    </AppLayout>
  );
}

function EmployeeEditor({
  employee,
  onClose,
  onSaved,
}: {
  employee?: Employee;
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useAction((message) => toast.error(message));
  const [fullName, setFullName] = useState(employee?.fullName ?? "");
  const [phone, setPhone] = useState(employee?.phone ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [status, setStatus] = useState<Employee["status"]>(employee?.status ?? "ACTIVE");

  const save = () => {
    const message = validateEmployee(fullName, phone, email);
    if (message) {
      toast.error(message);
      return;
    }
    void action.run(async () => {
      const payload = {
        fullName: fullName.trim().replace(/\s+/g, " "),
        phone: phone.replace(/\D/g, ""),
        email: email.trim().toLowerCase(),
        status,
      };
      if (employee) await updateEmployee(employee.id, payload);
      else await createEmployee(payload);
      toast.success(employee ? "Đã cập nhật nhân viên." : "Đã thêm nhân viên.");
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
          <label htmlFor="employee-full-name">Họ tên</label>
          <input
            className="hr-input"
            id="employee-full-name"
            maxLength={150}
            onChange={(event) => setFullName(event.target.value)}
            required
            type="text"
            value={fullName}
          />
        </div>
        <div className="hr-field">
          <label htmlFor="employee-phone">Điện thoại</label>
          <input
            className="hr-input"
            id="employee-phone"
            maxLength={20}
            onChange={(event) => setPhone(event.target.value)}
            pattern="[0-9 ]{10,20}"
            required
            title="10 chữ số, đầu số di động Việt Nam hợp lệ"
            type="tel"
            value={phone}
          />
        </div>
        <div className="hr-field">
          <label htmlFor="employee-email">Email</label>
          <input
            className="hr-input"
            id="employee-email"
            maxLength={320}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </div>
        <div className="hr-field hr-field-full">
          <label htmlFor="employee-status">Trạng thái</label>
          <select
            className="hr-select"
            id="employee-status"
            onChange={(event) => setStatus(event.target.value as Employee["status"])}
            value={status}
          >
            <option value="ACTIVE">{statusLabel.ACTIVE}</option>
            <option value="INACTIVE">{statusLabel.INACTIVE}</option>
          </select>
          <span className="hr-hint">Chuyển sang “Ngừng làm việc” nếu nhân viên không còn tham gia lịch làm.</span>
        </div>
      </div>
      <div className="hr-modal-footer">
        <Button disabled={action.busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
        <Button disabled={action.busy} type="submit">{action.busy ? "Đang lưu…" : "Lưu nhân viên"}</Button>
      </div>
    </form>
  );
}
