import type { PriceChoice, SellingPriceProposal } from "@/api/selling-price-policy";
import { money } from "./shared";

export function ReceiptSellingPriceReview({ proposals, choices, onChange, isOwner, disabled }: {
  proposals: SellingPriceProposal[]; choices: PriceChoice[]; onChange: (choices: PriceChoice[]) => void;
  isOwner: boolean; disabled: boolean;
}) {
  if (!proposals.length) return null;
  return <div className="purchase-confirm mt-4"><h3>Giá bán sau lần nhận hàng này</h3><p>Chỉ cập nhật sau khi phiếu nhận thành công. Đơn bán đã lưu giữ giá cũ; giá vốn bình quân được tính riêng.</p>
    {proposals.map(proposal => {
      const choice = choices.find(item => item.variantId === proposal.variantId);
      const canChoose = proposal.price !== null && (proposal.action === "AUTO" || proposal.action === "REVIEW");
      return <article key={proposal.variantId} className="my-3 rounded-lg border bg-white p-3"><strong>{proposal.sku}</strong><p>Giá nhập thực nhận/sp: {money(proposal.cost)} · Giá bán hiện tại: {money(proposal.oldPrice)}</p>
        {proposal.price !== null && <><p>{proposal.formula}</p><p>Trước làm tròn: {money(proposal.rawPrice!)} → Giá bán đề xuất: <strong>{money(proposal.price)}</strong></p><p>Markup sau làm tròn: {proposal.actualMarkup ?? "—"}% · Margin: {proposal.actualMargin ?? "—"}%</p></>}
        <p>{proposal.notice}</p>{proposal.actualNetRate !== null && <p>Lãi sau các chi phí đã khai báo: {proposal.actualNetRate}% trên giá bán.</p>}
        {canChoose && isOwner ? <label className="purchase-field"><span>Quyết định giá bán</span><select disabled={disabled} value={choice === undefined ? "DEFAULT" : choice.apply ? "APPLY" : "KEEP"} onChange={event => {
          const rest = choices.filter(item => item.variantId !== proposal.variantId);
          onChange(event.target.value === "DEFAULT" ? rest : [...rest, { variantId: proposal.variantId, apply: event.target.value === "APPLY" }]);
        }}><option value="DEFAULT">{proposal.action === "AUTO" ? "Theo chính sách: tự áp dụng giá mới" : "Giữ giá hiện tại, lưu đề xuất chờ chủ duyệt"}</option><option value="APPLY">Áp dụng giá đề xuất khi nhập kho</option><option value="KEEP">Giữ giá hiện tại, bỏ qua đề xuất lần này</option></select></label>
          : canChoose && <p>{proposal.action === "AUTO" ? "Tự áp dụng theo chính sách chủ cửa hàng đã bật." : "Giữ giá hiện tại; chủ cửa hàng duyệt sau tại Chính sách giá bán của SKU."}</p>}
      </article>;
    })}
  </div>;
}
