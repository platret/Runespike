import { useMemo } from "react";
import { actions, useApp, type ChampSelectState, type Derived } from "../app/store";
import * as bridge from "../bridge";
import { historyForMode } from "../engine/mode";
import { pickOptions, pickVerdict, signedPct, type PickOption } from "../engine/pickOptions";
import { findTierRow } from "../engine/sources/tierlists";
import { t, tf } from "../i18n";
import { rateName } from "../ui/arenaText";
import { Skeleton } from "../ui/controls";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { PickingIcon } from "../ui/PickingIcon";
import { yourChampions } from "./draftModel";
import { TierBadge, fmtPct } from "./TierList";
import "./champselect-mini.css";

const MAX_CHIPS = 5;
const MAX_YOURS = 3;
const SHORT: Record<string, string> = { "Swap if you can": "Swap||pick bar", "Stronger team pick": "Team pick" };
const SOURCE: Partial<Record<PickOption["source"], string>> = { card: "Card", bench: "Bench", team: "Teammate" };

interface Chip extends PickOption {
  yours?: boolean;
}

function open(id: string) {
  actions.setExploreChampion(id);
  actions.setTab("live");
  void bridge.setMiniMode(false);
}

export function ChampSelectMini({ d, sample, maxChips = MAX_CHIPS }: { d: Derived | null; sample?: ChampSelectState; maxChips?: number }) {
  const real = useApp((s) => s.champSelect);
  const cs = sample ?? real;
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const favorites = useApp((s) => s.settings.favorites);
  const mode = d?.gameMode ?? "sr";
  const rows = useApp((s) => s.tierLists[mode]?.rows);
  const pending = useApp((s) => s.settings.webStats && s.tierLists[mode]?.status !== "error");
  const me = cs?.me ?? cs?.hover;
  const position = cs?.position || d?.position;
  const r = useMemo(() => pickOptions({ mode, me, team: cs?.team ?? [], bench: cs?.bench ?? [], offers: cs?.offers, rows, myPosition: position, championsById: data?.championsById }), [mode, me, cs, rows, position, data]);
  const chips = useMemo<Chip[]>(() => {
    const options = r.options.filter((o) => o.source !== "you");
    if (mode !== "sr" || !data || !cs) return options.slice(0, maxChips);
    const mine = findTierRow(rows, me?.id, position);
    const yours = yourChampions({ data, favorites, history: historyForMode(history, mode), mode, rows, position, team: cs.team, me, limit: MAX_YOURS }).map<Chip>((y) => ({
      id: y.champion.id,
      name: y.champion.name,
      champ: y.champion,
      source: "pool",
      row: y.row,
      delta: y.row && mine ? y.row.winRate - mine.winRate : undefined,
      yours: true,
    }));
    return [...yours, ...options.filter((o) => !yours.some((y) => y.id === o.id))].slice(0, maxChips);
  }, [r, mode, data, cs, rows, me, position, favorites, history, maxChips]);
  const loading = !sample && !!cs && rows === undefined && pending;
  const empty = !cs ? "Waiting for your champion…" : mode === "sr" ? "No tier data for this role yet." : mode === "arena" ? "Your teammates' champions show up here." : "No bench champions yet";
  return (
    <div
      className="csm"
      role="region"
      aria-label={t("Pick bar")}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        void bridge.startDrag();
      }}
    >
      <button type="button" className="csm-me" disabled={!me} onClick={() => me && open(me.id)} title={me ? tf("Open {name}", { name: me.name }) : undefined}>
        {me ? <GameIcon src={me.icon} name={me.name} size={56} round /> : <PickingIcon size={56} round />}
        <span className="csm-me-text">
          <span className="csm-note">{t(cs?.me || !me ? "Your pick" : "Hovering")}</span>
          <strong>{me?.name ?? t("Pick a champion")}</strong>
          {me && <span className="csm-note tnum">{r.mine ? tf("{tier} tier · {pct}", { tier: r.mine.tier, pct: fmtPct(r.mine.winRate) }) : loading ? t("Loading") : t("No data")}</span>}
        </span>
      </button>
      <div className="csm-chips">
        {loading ? (
          Array.from({ length: MAX_CHIPS }, (_, i) => (
            <span key={i} className="csm-chip csm-chip-skel">
              <Skeleton w={36} h={36} round />
              <Skeleton w={48} h={10} />
            </span>
          ))
        ) : chips.length ? (
          chips.map((o) => <PickChip key={`${o.source}-${o.id}`} o={o} best={r.upgrade?.id === o.id && o.source !== "pool"} mode={mode} />)
        ) : (
          <span className="csm-none">{t(empty)}</span>
        )}
      </div>
      <div className="csm-actions">
        <button type="button" className="icon-btn icon-btn-sm" title={t("Expand")} aria-label={t("Expand")} onClick={() => void bridge.setMiniMode(false)}>
          <Icon name="window" size={14} />
        </button>
        <button type="button" className="icon-btn icon-btn-sm" title={t("Close")} aria-label={t("Close")} onClick={() => void bridge.hideOverlay()}>
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}

function PickChip({ o, best, mode }: { o: Chip; best: boolean; mode: Derived["gameMode"] }) {
  const v = pickVerdict(o, mode === "arena");
  const tone = v.tone === "up" ? "ok" : v.tone === "down" ? "bad" : "dim";
  const rank = o.row?.rank === undefined ? "" : `#${o.row.rank}`;
  const source = SOURCE[o.source] ? t(SOURCE[o.source]!) : rank;
  const verdict = v.text === "—" ? source : t(SHORT[v.text] ?? v.text);
  const last = o.yours ? t("Yours") : o.delta === undefined && o.source === "pool" ? tf("Best {rank}", { rank }) : verdict;
  return (
    <button
      type="button"
      className={`csm-chip ${best ? "is-best" : ""} ${o.yours ? "is-yours" : ""}`}
      onClick={() => open(o.id)}
      title={[o.name, source, o.row && `${t(rateName(mode))} ${fmtPct(o.row.winRate)}`, v.text !== "—" && t(v.text)].filter(Boolean).join(" · ")}
      aria-label={`${o.name}: ${last}`}
    >
      <span className="csm-chip-icon">
        <GameIcon src={o.champ?.icon} name={o.name} size={36} round />
        {o.row && <TierBadge tier={o.row.tier} size="sm" />}
      </span>
      <strong className="csm-chip-name">{o.name}</strong>
      <span className="tnum">
        {o.row ? fmtPct(o.row.winRate) : t("No data")}
        {o.delta !== undefined && <span className={tone}> {signedPct(o.delta)}</span>}
      </span>
      <span className={`csm-verdict ${best ? "ok" : "csm-note"}`}>{last}</span>
    </button>
  );
}
