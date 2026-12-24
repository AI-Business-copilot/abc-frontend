import { Search, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import type { WorkspaceModule } from "@/app/navigation/types";
import { Modal } from "@/components/ui/modal";

interface WorkspaceLauncherProps {
  modules: WorkspaceModule[];
  open: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}

export function WorkspaceLauncher({ modules, open, query, onQueryChange, onClose }: WorkspaceLauncherProps) {
  const normalized = query.trim().toLocaleLowerCase("vi");
  const results = modules.filter((module) => `${module.label} ${module.items.map((item) => item.label).join(" ")}`.toLocaleLowerCase("vi").includes(normalized));

  return <>
    <a className="erp-skip" href="#workspace-content">Đến nội dung chính</a>
    <header className="erp-header">
      <div className="erp-globalbar">
        <button className="erp-launcher-toggle" type="button" aria-label="Mở ứng dụng" aria-haspopup="dialog" aria-expanded={launcherOpen} onClick={() => setLauncherOpen(true)}><Grid2X2 size={20} /><span>Ứng dụng</span></button>
        <Link className="erp-brand" to="/app" aria-label="ABC Copilot không gian làm việc"><strong>abc<span>.</span></strong><span>Business Copilot</span></Link>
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
    <Modal open={launcherOpen} title="Ứng dụng" onClose={() => setLauncherOpen(false)} size="wide" className="erp-launcher" bodyClassName="erp-launcher-body">
      <div className="erp-launcher-search"><Search size={18} aria-hidden="true" /><input aria-label="Tìm ứng dụng hoặc chức năng" placeholder="Tìm ứng dụng hoặc chức năng…" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus /></div>
      <nav aria-label="Điều hướng chính" className={normalized ? "erp-launcher-results" : "erp-app-grid"}>
        {results.map((module) => <div key={module.id} className="erp-app-group">
          <Link to={module.items[0].to} onClick={() => setLauncherOpen(false)} className="erp-app-tile"><span className={`erp-app-icon ${module.tone}`}><module.icon size={26} strokeWidth={1.6} /></span><strong>{module.label}</strong><small>{module.items.length} chức năng</small></Link>
          {normalized && <div className="erp-app-matches">{module.items.filter((item) => item.label.toLocaleLowerCase("vi").includes(normalized) || module.label.toLocaleLowerCase("vi").includes(normalized)).map((item) => <Link key={item.to} to={item.to} onClick={() => setLauncherOpen(false)}>{item.label}</Link>)}</div>}
        </div>)}
      </nav>
      {results.length === 0 && <p className="erp-launcher-empty" role="status">Không tìm thấy ứng dụng. Thử một tên hoặc chức năng khác.</p>}
      <p className="erp-launcher-note"><Sparkles size={14} />Không gian làm việc của bạn · ABC Business Copilot</p>
    </Modal>
  </>;
}

  return (
    <Modal open={open} title="Ứng dụng" onClose={onClose} size="wide" className="erp-launcher" bodyClassName="erp-launcher-body">
      <div className="erp-launcher-search"><Search size={18} aria-hidden="true" /><input aria-label="Tìm ứng dụng hoặc chức năng" placeholder="Tìm ứng dụng hoặc chức năng…" value={query} onChange={(event) => onQueryChange(event.target.value)} autoFocus /></div>
      <nav aria-label="Điều hướng chính" className={normalized ? "erp-launcher-results" : "erp-app-grid"}>
        {results.map((module) => <div key={module.id} className="erp-app-group">
          <Link to={module.items[0].to} onClick={onClose} className="erp-app-tile"><span className={`erp-app-icon ${module.tone}`}><module.icon size={26} strokeWidth={1.6} /></span><strong>{module.label}</strong><small>{module.items.length} chức năng</small></Link>
          {normalized && <div className="erp-app-matches">{module.items.filter((item) => item.label.toLocaleLowerCase("vi").includes(normalized) || module.label.toLocaleLowerCase("vi").includes(normalized)).map((item) => <Link key={item.to} to={item.to} onClick={onClose}>{item.label}</Link>)}</div>}
        </div>)}
      </nav>
      {results.length === 0 && <p className="erp-launcher-empty" role="status">Không tìm thấy ứng dụng. Thử một tên hoặc chức năng khác.</p>}
      <p className="erp-launcher-note"><Sparkles size={14} />Không gian làm việc của bạn · ABC Business Copilot</p>
    </Modal>
  );
}
