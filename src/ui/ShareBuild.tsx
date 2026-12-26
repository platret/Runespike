import { useState } from "react";
import { MODE_LABEL, actions, type Derived } from "../app/store";
import { encodeBuild } from "../engine/shareCode";
import { tf, t as tx } from "../i18n";
import { toast } from "./Toasts";

export function ShareBuildItems({ d, onDone }: { d: Derived; onDone: () => void }) {
  const [text, setText] = useState<string>();
  const c = d.baseChampion;
  if (!c) return null;

  const share = async () => {
    const code = encodeBuild({ champion: c.id, mode: d.gameMode, position: d.gameMode === "sr" ? d.position : undefined, style: d.variant?.id, choice: d.choice ?? {} });
    try {
      await navigator.clipboard.writeText(code);
      toast(tf("{name} build code copied", { name: c.name }), "info", { id: "share-build", detail: tx("Send it to a friend: they paste it with “Paste build code” on the Build tab.") });
      onDone();
    } catch {
      setText(code);
    }
  };
  const paste = () => {
    const r = actions.importBuildCode(text ?? "");
    if (!r.ok) return void toast(r.error, "warn", { id: "share-build" });
    toast(tf("Imported {name} build", { name: r.champion }), "info", {
      id: "share-build",
      detail: r.mode !== d.gameMode ? tf("Saved for {mode}. It shows when you play that mode.", { mode: tx(MODE_LABEL[r.mode]) }) : tx("Your picks for this champion were updated."),
    });
    onDone();
  };

  return (
    <>
      <button type="button" className="bm-item" onClick={() => void share()} title={tx("Copy a code with this build's picks to share")}>
        {tx("Copy build code")}
      </button>
      {text === undefined ? (
        <button type="button" className="bm-item" onClick={() => setText("")} title={tx("Import a build code from a friend")}>
          {tx("Paste build code")}
        </button>
      ) : (
        <form
          className="bm-paste"
          onSubmit={(e) => {
            e.preventDefault();
            paste();
          }}
        >
          <input className="input" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="NX1-…" aria-label={tx("Build code")} spellCheck={false} />
          <button type="submit" className="btn" disabled={!text.trim()}>
            {tx("Import")}
          </button>
        </form>
      )}
    </>
  );
}
