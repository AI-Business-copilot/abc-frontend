import { useState } from "react";
import { Send } from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = { busy: boolean; onAsk: (question: string) => void; compact: boolean };

/** Free typing is the second way in; the page decides whether it is understood. */
export function AskBox({ busy, onAsk, compact }: Props) {
  const [text, setText] = useState("");
  const submit = () => { const question = text.trim(); if (question && !busy) { onAsk(question); setText(""); } };
  return (
    <form className="qa-ask" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <label htmlFor="qa-free-text">{compact ? "Hoặc gõ câu hỏi" : "Hoặc gõ câu hỏi của bạn"}</label>
      <div>
        <input id="qa-free-text" maxLength={500} onChange={(event) => setText(event.target.value)} placeholder="Ví dụ: hôm nay bán được bao nhiêu tiền?" value={text} />
        <Button disabled={busy || !text.trim()} type="submit"><Send aria-hidden="true" size={15} /> Hỏi</Button>
      </div>
    </form>
  );
}
