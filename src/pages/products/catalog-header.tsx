import { Landmark, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { usePermissions } from "@/hooks/use-permissions";

type CatalogHeaderProps = {
  active:
  | "products"
  | "categories"
  | "attributes"
  | "inventory"
  | "stock-audit"
  | "stock-log"
  | "lots"
  | "shelves"
  | "scrap"
  | "orders"
  | "receipts"
  | "suppliers"
  | "sales"
  | "pos"
  | "customers";
  keyword: string;
  onKeywordChange: (value: string) => void;
  mode?: "catalog" | "inventory" | "purchases" | "sales";
  onSearch?: () => void;
  onBankSettings?: () => void;
  showBackLink?: boolean;
};

export function CatalogHeader({ active, keyword, onKeywordChange, onSearch, mode = "catalog", onBankSettings }: CatalogHeaderProps) {
  const navigate = useNavigate();
  const { isOwner } = usePermissions();
  // Products has its own server-backed control panel. Other screens retain header search.
  return <WorkspaceHeader tools={<>
    {active !== "products" && <form className="erp-module-search" role="search" onSubmit={(event) => { event.preventDefault(); onSearch?.(); }}>
      <input aria-label={mode === "sales" ? "Tra cứu đơn bán hoặc khách hàng" : mode === "purchases" ? "Tra cứu chứng từ hoặc nhà cung cấp" : "Tra cứu hàng hóa"} placeholder="Tìm kiếm…" value={keyword} maxLength={255} onChange={(event) => onKeywordChange(event.target.value)} />
      <button type="submit" aria-label="Tìm kiếm"><Search size={16} /></button>
    </form>}
    {mode === "sales" && isOwner && <button type="button" className="erp-bank-action" onClick={() => onBankSettings ? onBankSettings() : navigate("/app/business/payments")}><Landmark size={15} />Ngân hàng nhận tiền</button>}
  </>} />;
}
