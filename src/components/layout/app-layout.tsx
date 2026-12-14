import type { ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { WorkspaceHeader } from "./workspace-header";

export function AppLayout({ children, contentClassName }: { children?: ReactNode; contentClassName?: string }) {
  return <div className="app-frame erp-workspace"><div className="app-main">
    <WorkspaceHeader />
    <main id="workspace-content" tabIndex={-1} className={`app-content${contentClassName ? ` ${contentClassName}` : ""}`}>{children ?? <Outlet />}</main>
    <footer className="app-footer"><span>ABC Business Copilot</span><span>Không gian làm việc của bạn</span></footer>
  </div></div>;
}
