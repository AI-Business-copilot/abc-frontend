import { useState } from "react";
import { ShieldCheck } from "lucide-react";

import { getOpenAiConsent, setOpenAiConsent } from "@/api/assistant";
import { Button } from "@/components/ui/button";
import { ErrorBox, useAction, useLoad } from "@/pages/purchases/shared";

/** Only needed for the optional "understand free typing better" step; the ready-made questions never leave the system. */
export function ConsentPanel({ isOwner }: { isOwner: boolean }) {
  const consent = useLoad(getOpenAiConsent, []);
  const action = useAction();
  const [agreed, setAgreed] = useState(false);
  const enabled = consent.data?.enabled === true;
  return (
    <details className="qa-consent">
      <summary><ShieldCheck aria-hidden="true" size={15} /> Hiểu câu hỏi gõ tự do tốt hơn bằng OpenAI <span className={`qa-pill${enabled ? " on" : ""}`}>{consent.data ? (enabled ? "Đang bật" : "Đang tắt") : "…"}</span></summary>
      <p>Các câu hỏi chọn sẵn và phần lớn câu hỏi gõ thông thường được hiểu ngay trong hệ thống, không gửi đi đâu. Khi hệ thống chưa hiểu, nếu chủ cửa hàng cho phép, nội dung câu hỏi (không kèm số liệu kinh doanh) được gửi tới OpenAI để chọn đúng câu hỏi trong danh sách.</p>
      <p>OpenAI xử lý dữ liệu theo chính sách của họ; yêu cầu được gửi với tùy chọn không lưu phản hồi. Ngừng chia sẻ không thu hồi dữ liệu đã gửi. Đừng nhập thông tin bạn không muốn chia sẻ.</p>
      <ErrorBox error={consent.error} /><ErrorBox error={action.error} />
      {isOwner && consent.data && (enabled
        ? <Button disabled={action.busy} onClick={() => void action.run(async () => { await setOpenAiConsent(false); setAgreed(false); consent.reload(); })} size="sm" type="button" variant="outline">Ngừng chia sẻ với OpenAI</Button>
        : <div className="qa-consent-action">
          <label><input checked={agreed} onChange={(event) => setAgreed(event.target.checked)} type="checkbox" /> Tôi là chủ cửa hàng và đồng ý cho người dùng được cấp quyền gửi nội dung câu hỏi tới OpenAI như mô tả.</label>
          <Button disabled={!agreed || action.busy} onClick={() => void action.run(async () => { await setOpenAiConsent(true); consent.reload(); })} size="sm" type="button">Cho phép chia sẻ với OpenAI</Button>
        </div>)}
      {!isOwner && consent.data && !enabled && <p>Chỉ chủ cửa hàng mới bật được tùy chọn này.</p>}
    </details>
  );
}
