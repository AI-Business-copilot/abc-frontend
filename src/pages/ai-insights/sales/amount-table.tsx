import type { PerformanceAmounts, PerformanceComparison } from "@/api/product-performance";
import { posMoney } from "../pos-format";

const FIELDS: { label: string; key: keyof PerformanceAmounts; currency?: boolean }[] = [
  { label: "Doanh thu thuần", key: "netRevenue", currency: true },
  { label: "Lợi nhuận gộp", key: "grossProfit", currency: true },
  { label: "Số lượng bán", key: "unitsSold" },
  { label: "Số lượng trả", key: "unitsReturned" },
  { label: "Biên lợi nhuận gộp", key: "marginPercent" },
  { label: "Tiền hàng trước giảm giá", key: "grossSales", currency: true },
  { label: "Giảm giá", key: "discountAmount", currency: true },
  { label: "Hoàn tiền", key: "refundAmount", currency: true },
  { label: "Giá vốn sau hàng trả đủ điều kiện", key: "netCogs", currency: true },
];

function cell(amounts: PerformanceAmounts, field: (typeof FIELDS)[number]) {
  const value = amounts[field.key];
  if (value === null) return "Chưa tính được";
  if (field.key === "marginPercent") return `${String(value).replace(".", ",")}%`;
  return field.currency ? posMoney(String(value)) : Number(value).toLocaleString("vi-VN");
}

export function AmountTable({ comparison }: { comparison: Pick<PerformanceComparison, "current" | "previous"> }) {
  return (
    <div className="bd-table-wrap"><table className="bd-table">
      <thead><tr><th>Chỉ số</th><th>Kỳ này</th><th>Kỳ trước</th></tr></thead>
      <tbody>{FIELDS.map((field) => <tr key={field.key}><td>{field.label}</td><td>{cell(comparison.current, field)}</td><td>{cell(comparison.previous, field)}</td></tr>)}</tbody>
    </table></div>
  );
}
