import { t as tx } from "../i18n";
import { te } from "../i18nText";
import type { BuildPlan } from "../engine/build";
import type { AugmentPlanNote } from "../engine/augmentItems";
import { Icon } from "./icons";
import "./augmentNotes.css";

export function AugmentTag({ augment, label = true }: { augment: string; label?: boolean }) {
  return (
    <span className={`badge aug-tag ${label ? "" : "aug-tag-dot"}`} title={`${tx("Augment")}: ${augment}`} aria-label={`${tx("Augment")}: ${augment}`}>
      <Icon name="augments" size={label ? 12 : 11} />
      {label && tx("Augment")}
    </span>
  );
}

function QuestLine({ note, nextId }: { note: AugmentPlanNote; nextId?: number }) {
  const items = note.quest ?? [];
  const next = items.find((q) => !q.owned && q.item && q.item.id === nextId) ?? items.find((q) => !q.owned && q.item);
  return (
    <li className="aug-note aug-quest">
      <span className="badge aug-chip">{tx("Quest")}</span>
      <span className="aug-note-text">
        <strong>{note.augment}:</strong>
        {note.done ? (
          <span className="aug-q is-owned">
            {" "}
            {tx("Quest complete")} <Icon name="check" size={11} strokeWidth={3} />
          </span>
        ) : (
          items.map((q, i) => (
            <span key={q.name} className={`aug-q ${q.owned ? "is-owned" : ""} ${q === next ? "is-next" : ""} ${q.item ? "" : "is-missing"}`}>
              {i === 0 ? " " : " · "}
              {q.name}
              {q.owned ? (
                <>
                  {" "}
                  <Icon name="check" size={11} strokeWidth={3} />
                </>
              ) : q === next ? (
                ` (${tx("next||quest item")})`
              ) : (
                ""
              )}
            </span>
          ))
        )}
        {note.reward && <span> → {te(note.reward)}</span>}
        {note.hint && !note.done && <span className="aug-hint"> · {te(note.hint)}</span>}
      </span>
    </li>
  );
}

export function QuestProgress({ plan }: { plan: BuildPlan }) {
  const quests = plan.augments.filter((a) => a.kind === "quest");
  if (!quests.length) return null;
  return (
    <ul className="aug-notes">
      {quests.map((q) => (
        <QuestLine key={q.augment} note={q} nextId={plan.next?.rec.item.id} />
      ))}
    </ul>
  );
}

export function BuildNotes({ plan }: { plan: BuildPlan }) {
  const quests = plan.augments.filter((a) => a.kind === "quest");
  const grants = plan.augments.filter((a) => a.kind === "grant");
  if (!quests.length && !grants.length && !plan.dropped.length) return null;
  return (
    <ul className="aug-notes">
      {quests.map((q) => (
        <QuestLine key={q.augment} note={q} nextId={plan.next?.rec.item.id} />
      ))}
      {grants.map((g) => (
        <li key={`g-${g.augment}-${g.item?.id}`} className="aug-note">
          <span className="badge aug-chip">{tx("Augment")}</span>
          <span className="aug-note-text">{te(g.text)}</span>
        </li>
      ))}
      {plan.dropped.map((d) => (
        <li key={`d-${d.item.id}`} className="aug-note aug-drop">
          <Icon name="info" size={14} />
          <span className="aug-note-text">{te(d.reason)}</span>
        </li>
      ))}
    </ul>
  );
}
