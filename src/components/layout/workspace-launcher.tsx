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
