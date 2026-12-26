import type { ReactNode } from "react";

/** The pieces the guide's articles are written with: formulas, callouts, parameter tables and tables. */
export const Formula = ({ children }: { children: string }) => <pre className="fg-formula">{children}</pre>;

export function Callout({ kind, title, children }: { kind: "know" | "example" | "note"; title: string; children: ReactNode }) {
  return (
    <aside className={`fg-callout ${kind}`}>
      <strong className="fg-callout-title">{title}</strong>
      {children}
    </aside>
  );
}

export function Params({ rows, label }: { rows: Array<[string, string]>; label: string }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fg-table">
        <caption className="sr-only">{label}</caption>
        <thead><tr><th>Tham số</th><th>Giá trị</th></tr></thead>
        <tbody>{rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function Table({ label, head, rows, numeric = [], total }: { label: string; head: string[]; rows: ReactNode[][]; numeric?: number[]; total?: ReactNode[] }) {
  const cls = (index: number) => (numeric.includes(index) ? "num" : undefined);
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fg-table">
        <caption className="sr-only">{label}</caption>
        <thead><tr>{head.map((cell, index) => <th className={cls(index)} key={index}>{cell}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, at) => <tr key={at}>{row.map((cell, index) => (index === 0 ? <th className={cls(index)} key={index} scope="row">{cell}</th> : <td className={cls(index)} key={index}>{cell}</td>))}</tr>)}
          {total && <tr className="fg-total">{total.map((cell, index) => (index === 0 ? <th key={index} scope="row">{cell}</th> : <td className={cls(index)} key={index}>{cell}</td>))}</tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Days before, during and after each occasion, as abc-backend EVENT_SPECS has them: [occasion, group, before, during, after]. */
export const EVENT_WINDOWS: Array<[string, string, string, string, string]> = [
  ["Tết", "Tết", "21 ngày", "7 ngày", "14 ngày"],
  ["Valentine, 8/3, 20/10, Ngày của Mẹ", "Dịp tặng quà", "5 ngày", "1 ngày", "2 ngày"],
  ["20/11", "Dịp tặng quà", "4 ngày", "1 ngày", "1 ngày"],
  ["Trung thu", "Dịp tặng quà", "7 ngày", "1 ngày", "3 ngày"],
  ["Giáng sinh", "Dịp tặng quà", "10 ngày", "3 ngày", "7 ngày"],
  ["9/9, 10/10, 11/11, 12/12", "Ngày hội mua sắm", "2 ngày", "1 ngày", "2 ngày"],
  ["Black Friday", "Ngày hội mua sắm", "3 ngày", "3 ngày", "3 ngày"],
  ["Tựu trường", "Mùa tựu trường", "14 ngày", "1 ngày", "5 ngày"],
];
