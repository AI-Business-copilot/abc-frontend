import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { supabaseConfigured } from "@/lib/supabase";

interface AuthShellProps { eyebrow?: string; title: string; description?: string; children: ReactNode }
export function AuthShell({ title, description, children }: AuthShellProps) {
  return <main className="erp-auth">
    <Link className="erp-brand erp-auth-brand" to="/" aria-label="ABC Copilot trang chủ"><strong>abc<span>.</span></strong><span>Business Copilot</span></Link>
    <section className="erp-auth-card" aria-label={title}>
      <h1>{title}</h1>
      {description && <p className="erp-auth-description">{description}</p>}
      {!supabaseConfigured && <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="alert">Chưa cấu hình Supabase: thêm <code>VITE_SUPABASE_URL</code> và <code>VITE_SUPABASE_ANON_KEY</code> vào <code>abc-frontend/.env</code>.</div>}
      {children}
    </section>
    <nav className="erp-auth-support" aria-label="Hỗ trợ tài khoản"><Link to="/">Trang giới thiệu</Link><a href="mailto:hotro@abc-retail.vn">Liên hệ hỗ trợ</a><a href="tel:02873006868">028.7300.6868</a></nav>
    <p className="erp-auth-footer">ABC Business Copilot · Quản lý công việc, kết nối dữ liệu.</p>
  </main>;
}
