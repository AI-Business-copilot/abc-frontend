import { useEffect, useRef, useState } from "react";
import { Bot, MessageCircle, Sparkles } from "lucide-react";

import {
  askQuestion, createConversation, getCatalog, getConversation, isAnswerV2, matchQuestion,
  type AnswerV2, type AssistantEvidence, type AssistantMessage, type CatalogIntent, type Conversation, type ItemOption,
} from "@/api/assistant";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/hooks/use-permissions";
import { ErrorBox, useAction, useLoad } from "@/pages/purchases/shared";
import { AnswerCard } from "./answer-card";
import { AskBox } from "./ask-box";
import { defaultValues, fillQuestion, toSlots, type Values } from "./ask";
import { ConsentPanel } from "./consent-panel";
import { HistoryPanel } from "./history-panel";
import { QuestionBrowser } from "./question-browser";
import { SlotForm } from "./slot-form";
import { LegacyAnswerFor } from "../legacy-answers";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../assistant.css";
import "./assistant-qa.css";

type Draft = { intent: CatalogIntent; values: Values; itemLabel: string; itemQuery: string };
type Clarify = { question: string; message: string; candidates: Array<{ intent: CatalogIntent; slots: Record<string, unknown> }>; aiAvailable?: boolean };

interface Exchange { id: string; question: AssistantMessage; answer: AssistantMessage | null }

function exchanges(messages: AssistantMessage[]): Exchange[] {
  const result: Exchange[] = [];
  for (const message of messages) {
    if (message.role === "user") result.push({ id: message.id, question: message, answer: null });
    else if (result.length && !result[result.length - 1].answer) result[result.length - 1].answer = message;
  }
  return result.reverse();
}

export function Workspace({ isOwner, compact = false }: { isOwner: boolean; compact?: boolean }) {
  const catalog = useLoad(getCatalog, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [clarify, setClarify] = useState<Clarify | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState("");
  const action = useAction();
  const locallyCreated = useRef<string | null>(null);
  const loadVersion = useRef(0);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const current = ++loadVersion.current;
    setLoadError("");
    if (selected && locallyCreated.current === selected) return () => { active = false; };
    locallyCreated.current = null;
    setConversation(null);
    if (selected) {
      getConversation(selected).then((value) => { if (active && loadVersion.current === current) setConversation(value); })
        .catch((error: unknown) => { if (active && loadVersion.current === current) setLoadError(error instanceof Error ? error.message : "Không tải được cuộc trò chuyện."); });
    }
    return () => { active = false; };
  }, [selected]);

  const intentOf = (id: string) => catalog.data?.intents.find((intent) => intent.id === id);

  /** Asks one question and adds the exchange to the conversation, starting a conversation first if there is none. */
  const perform = async (intent: string, slots: Record<string, unknown>, question?: string) => {
    let id = selected;
    if (!id) {
      const created = await createConversation();
      id = created.id; locallyCreated.current = id;
      setConversation({ ...created, messages: [] }); setSelected(id);
    }
    const result = await askQuestion(id, { intent, slots, question });
    ++loadVersion.current;
    setConversation((current) => current && current.id === id
      ? { ...current, messages: [...current.messages, ...result.messages] }
      : { id: id!, createdAt: result.messages[0].createdAt, updatedAt: result.messages[1].createdAt, messages: result.messages });
    setDraft(null); setClarify(null); setVersion((value) => value + 1);
    window.setTimeout(() => topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 0);
  };

  const openDraft = (intent: CatalogIntent, given: Record<string, unknown> = {}, itemQuery = "") => {
    setClarify(null);
    setDraft({ intent, values: defaultValues(intent, given), itemLabel: given.item ? "Mã hàng đã nhận diện từ câu hỏi" : "", itemQuery });
  };

  const pick = (intent: CatalogIntent) => {
    if (intent.slots.length === 0) { setDraft(null); setClarify(null); void action.run(() => perform(intent.id, {})); return; }
    openDraft(intent);
  };

  const askFree = (question: string) => void action.run(async () => {
    const match = await matchQuestion(question);
    if (match.status === "matched") {
      const intent = intentOf(match.intent);
      if (!intent) throw new Error("Câu hỏi này hiện không còn được hỗ trợ.");
      if (match.missing.length === 0) { await perform(match.intent, match.slots, question); return; }
      openDraft(intent, match.slots, question);
      setClarify({ question, message: "Mình hiểu bạn muốn hỏi thế này. Hãy chọn mã hàng để xem câu trả lời.", candidates: [] });
      return;
    }
    if (match.status === "suggest") {
      const candidates = match.candidates.flatMap((candidate) => { const intent = intentOf(candidate.intent); return intent ? [{ intent, slots: candidate.slots }] : []; });
      setDraft(null);
      setClarify({ question, message: "Mình chưa chắc bạn muốn hỏi gì. Có phải một trong những câu này?", candidates });
      return;
    }
    setDraft(null);
    setClarify({ question, message: match.note ?? "Mình chưa hiểu câu hỏi này. Hãy chọn một câu hỏi có sẵn bên dưới hoặc diễn đạt lại ngắn gọn hơn.", candidates: [], aiAvailable: match.aiAvailable });
  });

  const run = () => { if (draft) void action.run(() => perform(draft.intent.id, toSlots(draft.intent, draft.values), fillQuestion(draft.intent, draft.values, draft.itemLabel || undefined))); };
  const followUp = (followUp: AnswerV2["followUps"][number]) => void action.run(() => perform(followUp.intent, followUp.slots));
  const onItem = (item: ItemOption) => setDraft((current) => current && { ...current, values: { ...current.values, item: item.id }, itemLabel: `${item.name} (${item.sku})` });
  const items = conversation ? exchanges(conversation.messages) : [];

  return (
    <main className={`bd-page qa-page${compact ? " compact" : ""}`}>
      {!compact && (
        <header className="ai-header">
          <div className="ai-header-main">
            <h1><Sparkles aria-hidden="true" size={22} /> Hỏi đáp dữ liệu</h1>
            <p>Chọn một câu hỏi có sẵn hoặc tự gõ. Câu trả lời luôn nói rõ dựa trên dữ liệu nào, trong khoảng thời gian nào và nên làm gì tiếp. Trợ lý chỉ đọc số liệu, không thay đổi dữ liệu.</p>
          </div>
        </header>
      )}
      <div className="qa-layout">
        {!compact && <HistoryPanel busy={action.busy} onSelect={(id) => { setSelected(id); setDraft(null); setClarify(null); action.setError(""); }} selected={selected} version={version} />}
        <div className="qa-main">
          <section className="qa-composer">
            <ErrorBox error={catalog.error} />
            {catalog.error && <Button onClick={catalog.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
            {catalog.loading && <p className="qa-hint" role="status">Đang tải danh sách câu hỏi…</p>}
            {catalog.data && catalog.data.intents.length === 0 && <div className="bd-notice warning" role="alert">Bạn chưa có quyền xem dữ liệu nào mà trợ lý có thể trả lời.</div>}
            {catalog.data && catalog.data.intents.length > 0 && <>
              <AskBox busy={action.busy} compact={compact} onAsk={askFree} />
              <QuestionBrowser activeId={draft?.intent.id ?? null} catalog={catalog.data} compact={compact} onPick={pick} />
            </>}
            {clarify && (
              <div className="qa-clarify" role="status">
                <p><strong>“{clarify.question}”</strong></p>
                <p>{clarify.message}</p>
                {clarify.candidates.length > 0 && <ul>{clarify.candidates.map((candidate) => (
                  <li key={candidate.intent.id}><button disabled={action.busy} onClick={() => openDraft(candidate.intent, candidate.slots, clarify.question)} type="button">{fillQuestion(candidate.intent, defaultValues(candidate.intent, candidate.slots))}</button></li>
                ))}</ul>}
                {clarify.aiAvailable === false && <p className="qa-hint">Chủ cửa hàng có thể bật tùy chọn hiểu câu hỏi bằng OpenAI ở mục bên dưới để trợ lý hiểu câu gõ tự do tốt hơn.</p>}
              </div>
            )}
            {draft && <SlotForm busy={action.busy} intent={draft.intent} itemLabel={draft.itemLabel} itemQuery={draft.itemQuery} onCancel={() => setDraft(null)} onChange={(values) => setDraft({ ...draft, values })} onItem={onItem} onRun={run} values={draft.values} />}
            <ErrorBox error={action.error} />
            {!compact && <ConsentPanel isOwner={isOwner} />}
          </section>

          <div ref={topRef}>
            <ErrorBox error={loadError} />
            {selected && !conversation && !loadError && <p className="qa-hint" role="status">Đang tải cuộc trò chuyện…</p>}
            {action.busy && <p className="qa-working" role="status">Đang tìm câu trả lời, vui lòng đợi…</p>}
            {items.length === 0 && !selected && !action.busy && <div className="qa-empty"><Bot aria-hidden="true" size={22} /><strong>Chưa có câu hỏi nào</strong><p>Chọn một câu hỏi ở trên, ví dụ “Doanh thu 7 ngày qua là bao nhiêu?”.</p></div>}
            {items.map((exchange, index) => (
              <article aria-label={`Câu hỏi: ${exchange.question.content}`} className="qa-exchange" key={exchange.id}>
                <p className="qa-asked"><MessageCircle aria-hidden="true" size={15} /> {exchange.question.content}</p>
                {exchange.answer ? (
                  isAnswerV2(exchange.answer.evidence)
                    ? <AnswerCard answer={exchange.answer.evidence} busy={action.busy} onFollowUp={index === 0 ? followUp : undefined} />
                    : <div className="qa-legacy"><p className="qa-hint">Câu trả lời của phiên bản trước, chỉ để xem lại.</p><LegacyAnswerFor content={exchange.answer.content} evidence={exchange.answer.evidence as AssistantEvidence | null} /></div>
                ) : <p className="qa-hint">Chưa có câu trả lời.</p>}
              </article>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

export function AssistantPage() {
  const { isOwner } = usePermissions();
  return <AppLayout contentClassName="ai-insights-content"><Workspace isOwner={isOwner} /></AppLayout>;
}

