import "@/styles/hr.css";

import { RefreshCw } from "lucide-react";

import { AppLayout } from "@/components/layout/app-layout";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { getMyEmployeeProfile } from "@/services/hr.service";

function createdDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "long",
  }).format(new Date(value));
}

export function MyEmployeeProfilePage() {
  const result = useLoad(() => getMyEmployeeProfile(), []);
  const employee = result.data?.employee;

  return (
    <AppLayout>
      <div className="hr-page">
        <header className="hr-head">
          <div>
            <h1>Hồ sơ của tôi</h1>
            <p className="hr-subtitle">Thông tin nhân viên được liên kết với tài khoản đang đăng nhập.</p>
          </div>
          <Button disabled={result.loading} onClick={() => result.reload()} type="button" variant="outline">
            <RefreshCw size={15} /> Làm mới
          </Button>
        </header>

        {result.error && <Alert variant="destructive">{result.error}</Alert>}
        {result.loading ? (
          <section className="hr-panel"><div className="hr-empty"><strong>Đang tải hồ sơ…</strong></div></section>
        ) : employee ? (
          <section className="hr-panel">
            <h2 className="hr-panel-title">{employee.fullName}</h2>
            <dl className="hr-form-grid">
              <div className="hr-field">
                <dt className="hr-label">Mã nhân viên</dt>
                <dd>{employee.code}</dd>
              </div>
              <div className="hr-field">
                <dt className="hr-label">Trạng thái</dt>
                <dd>{employee.status === "ACTIVE" ? "Đang làm việc" : "Ngừng làm việc"}</dd>
              </div>
              <div className="hr-field">
                <dt className="hr-label">Số điện thoại</dt>
                <dd>{employee.phone || "Chưa cập nhật"}</dd>
              </div>
              <div className="hr-field">
                <dt className="hr-label">Email</dt>
                <dd>{employee.email || "Chưa cập nhật"}</dd>
              </div>
              <div className="hr-field">
                <dt className="hr-label">Ngày tạo hồ sơ</dt>
                <dd>{createdDate(employee.createdAt)}</dd>
              </div>
            </dl>
          </section>
        ) : null}
      </div>
    </AppLayout>
  );
}
