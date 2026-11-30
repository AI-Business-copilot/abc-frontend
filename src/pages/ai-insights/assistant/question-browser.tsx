import { useState } from "react";

import type { Catalog, CatalogIntent } from "@/api/assistant";
import { defaultValues, fillQuestion } from "./ask";

type Props = { catalog: Catalog; activeId: string | null; compact: boolean; onPick: (intent: CatalogIntent) => void };

/** The main way in: questions grouped by topic, each already worded as the owner would ask it. */
export function QuestionBrowser({ catalog, activeId, compact, onPick }: Props) {
  const [group, setGroup] = useState(catalog.groups[0]?.id ?? "");
  const current = catalog.groups.some((entry) => entry.id === group) ? group : catalog.groups[0]?.id ?? "";
  const intents = catalog.intents.filter((intent) => intent.group === current);
  return (
    <section aria-label="Câu hỏi có sẵn" className="qa-browser">
      <div aria-label="Nhóm câu hỏi" className="qa-groups" role="group">
        {catalog.groups.map((entry) => (
          <button aria-pressed={entry.id === current} key={entry.id} onClick={() => setGroup(entry.id)} type="button">
            {entry.label} <small>{catalog.intents.filter((intent) => intent.group === entry.id).length}</small>
          </button>
        ))}
      </div>
      <ul className={`qa-questions${compact ? " compact" : ""}`}>
        {intents.map((intent) => (
          <li key={intent.id}>
            <button aria-pressed={intent.id === activeId} className={intent.id === activeId ? "active" : ""} onClick={() => onPick(intent)} type="button">
              <strong>{fillQuestion(intent, defaultValues(intent))}</strong>
              <small>{intent.title}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
