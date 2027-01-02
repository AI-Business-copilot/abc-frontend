import { BriefcaseBusiness, ChevronDown, Grid2X2, LogOut, Settings2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Brand } from "@/components/layout/brand";
import { NotificationBell } from "@/components/layout/notification-bell";
import { useAuth } from "@/hooks/use-auth";
import { currentModule } from "@/app/navigation/model";
import { useWorkspaceNavigation } from "@/hooks/use-workspace-navigation";
import { WorkspaceLauncher } from "./workspace-launcher";

export function WorkspaceHeader({ tools, navigation, moduleLabel }: { tools?: ReactNode; navigation?: ReactNode; moduleLabel?: string }) {
  const { profile, logout } = useAuth();
  const modules = useWorkspaceNavigation();
  const location = useLocation();
  const active = currentModule(modules, location.pathname);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [query, setQuery] = useState("");
  const accountRef = useRef<HTMLDetailsElement>(null);
  const name = profile?.user.fullName || profile?.user.email || "Người dùng";
  const avatar = name.split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase();

  useEffect(() => {
    setLauncherOpen(false); setQuery("");
    if (accountRef.current) accountRef.current.open = false;
  }, [location.pathname, location.search]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) accountRef.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && accountRef.current?.open) {
        accountRef.current.open = false;
        accountRef.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, []);
  const normalized = query.trim().toLocaleLowerCase("vi");
  const results = modules.filter((module) => `${module.label} ${module.items.map((item) => item.label).join(" ")}`.toLocaleLowerCase("vi").includes(normalized));

  return <>
    <a className="erp-skip" href="#workspace-content">Đến nội dung chính</a>
    <header className="erp-header">
      <div className="erp-globalbar">
        <button className="erp-launcher-toggle" type="button" aria-label="Mở ứng dụng" aria-haspopup="dialog" aria-expanded={launcherOpen} onClick={() => setLauncherOpen(true)}><Grid2X2 size={20} /><span>Ứng dụng</span></button>
        <Brand compact className="erp-brand" tone="inverse" to="/app" ariaLabel="ABC Copilot không gian làm việc" />
        <span className="erp-header-divider" />
        <span className="erp-module-name">{moduleLabel || active?.label || "Tài khoản"}</span>
        <div className="erp-globalbar-right">
          <span className="erp-business" title={profile?.business?.name}><BriefcaseBusiness size={14} /><span>{profile?.business?.name || "Quản trị nền tảng"}</span></span>
          <NotificationBell />
          <details className="erp-account" ref={accountRef}>
            <summary aria-label={`Tài khoản: ${name}`}><span className="erp-avatar">{avatar}</span><span className="erp-account-name">{name}</span><ChevronDown size={13} /></summary>
            <div className="erp-account-panel">
              <strong>{name}</strong><span>{profile?.user.email}</span>
              {profile?.business && <small>{profile.business.name} · {profile.business.roleName || (profile.business.role === "OWNER" ? "Chủ doanh nghiệp" : "Nhân viên")}</small>}
              <Link to="/app/security"><Settings2 size={16} />Tài khoản & bảo mật</Link>
              <Link to="/">Trang giới thiệu</Link>
              <button type="button" onClick={() => void logout()}><LogOut size={16} />Đăng xuất</button>
            </div>
          </details>
        </div>
      </div>
      <div className="erp-contextbar">
        <nav aria-label="Điều hướng mô-đun" className="erp-module-nav">
          {navigation ?? active?.items.map((item) => <NavLink key={item.to} end={item.end} to={item.to} className={({ isActive }) => `erp-module-link${isActive ? " active" : ""}`}>{item.label}</NavLink>) ?? <Link className="erp-module-link" to="/app/security">Bảo mật tài khoản</Link>}
        </nav>
        {tools && <div className="erp-context-tools">{tools}</div>}
      </div>
    </header>
    <WorkspaceLauncher modules={modules} open={launcherOpen} query={query} onQueryChange={setQuery} onClose={() => setLauncherOpen(false)} />
  </>;
}
