import { useMemo } from "react";
import { actions, useApp, type ChampSelectState, type Derived } from "../app/store";
import { pickImpact } from "../engine/comp";
import { historyForMode } from "../engine/mode";
import { EVEN, pickOptions, pickVerdict, signedPct, type PickOption } from "../engine/pickOptions";
import { opggPosition } from "../engine/sources/opgg";
import { POSITION_LABEL } from "../engine/sources/tierlists";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { rateName } from "../ui/arenaText";
import { Empty, Skeleton, friendlyError } from "../ui/controls";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { Tip } from "../ui/Tip";
import { fitSentence, yourChampions } from "./draftModel";
import { ChampTierTip, TIER_SOURCE, TierBadge, fmtPct } from "./TierList";
import "./champ-select.css";

interface Row extends PickOption {
  record?: string;
  fit: string;
}

interface Column {
  id: string;
  title: string;
  hint: string;
  rows: Row[];
  empty: string;
  needsStats?: boolean;
}

export const useStatsPending = (mode: Derived["gameMode"]) => useApp((s) => s.settings.webStats && !s.tierLists[mode]?.rows && s.tierLists[mode]?.status !== "error");

export function useDraft(d: Derived, cs: ChampSelectState, team: Champion[], me: Champion | undefined) {
  const mode = d.gameMode;
  const rows = useApp((s) => s.tierLists[mode]?.rows);
  const championsById = useApp((s) => s.data?.championsById);
  const position = mode === "sr" ? cs.position || d.position : undefined;
  const pick = useMemo(() => pickOptions({ mode, me, team, bench: cs.bench, offers: cs.offers, rows, myPosition: position, championsById }), [mode, me, team, cs.bench, cs.offers, rows, position, championsById]);
  const role = opggPosition(position);
  return { ...pick, position, role: role && tx(POSITION_LABEL[role]) };
}

export type Draft = ReturnType<typeof useDraft>;

function PickRow({ o, d, best, onPick, onHover }: { o: Row; d: Derived; best: boolean; onPick: (id: string) => void; onHover: (c?: Champion) => void }) {
  const pending = useStatsPending(d.gameMode);
  const verdict = pickVerdict(o, d.gameMode === "arena");
  const played = o.row?.pickRate !== undefined ? tf("Picked in {pct} of games", { pct: fmtPct(o.row.pickRate) }) : "";
  const note = o.fit || played;
  const label = o.source === "pool" || !o.row || o.delta === undefined ? undefined : `${o.name}, ${tx(verdict.text)}, ${fmtPct(o.row.winRate)}`;
  const show = () => onHover(o.source === "team" ? undefined : o.champ);
  return (
    <li>
      <button type="button" className="row draft-row" data-champion={o.id} data-source={o.source} aria-label={label} onClick={() => onPick(o.id)} onMouseEnter={show} onFocus={show} onBlur={() => onHover()}>
        <GameIcon src={o.champ?.icon} name={o.name} size={40} round />
        <span className="row-main">
          <span className="draft-row-name">
            <span className="row-name">{o.name}</span>
            {o.record && <span className="draft-record tnum">{tf("{record} for you", { record: o.record })}</span>}
            {best && o.source !== "pool" && <span className="badge badge-good">{tx(verdict.text)}</span>}
          </span>
          {note && <span className="row-note">{note}</span>}
        </span>
        {o.row ? (
          <Tip content={<ChampTierTip e={{ row: o.row, name: o.name }} mode={d.gameMode} />}>
            <span className="draft-stat tnum">
              <TierBadge tier={o.row.tier} size="sm" />
              <span>
                {fmtPct(o.row.winRate)}
                {o.delta !== undefined && <span className={`draft-delta ${verdict.tone === "up" ? "ok" : verdict.tone === "down" ? "bad" : "dim"}`}>{signedPct(o.delta)}</span>}
              </span>
            </span>
          </Tip>
        ) : (
          <span className="dim">{pending ? <Skeleton w={64} h={12} /> : tx("No data")}</span>
        )}
      </button>
    </li>
  );
}

function StatsProblem({ d }: { d: Derived }) {
  const list = useApp((s) => s.tierLists[d.gameMode]);
  const webOn = useApp((s) => s.settings.webStats);
  if (!webOn)
    return (
      <Empty
        compact
        title="Live stats are off"
        action={
          <button type="button" className="btn btn-sm" onClick={() => void actions.updateSettings({ webStats: true })}>
            {tx("Turn on")}
          </button>
        }
      >
        Turn them on to see tiers and win rates.
      </Empty>
    );
  if (list?.status === "error")
    return (
      <Empty
        compact
        tone="error"
        icon="warning"
        title={tf("Couldn't reach {source}", { source: TIER_SOURCE[d.gameMode].name })}
        action={
          <button type="button" className="btn btn-sm" onClick={() => void actions.loadTierList(d.gameMode, true)}>
            {tx("Try again")}
          </button>
        }
      >
        {tx(friendlyError(list.error))}
      </Empty>
    );
  return (
    <div role="status" aria-label={tx("Loading tier data…")}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="row draft-row">
          <Skeleton w={40} h={40} round />
          <span className="row-main">
            <Skeleton w="38%" h={11} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function Recommendation({ d, draft, me, keep = false }: { d: Derived; draft: Draft; me?: Champion; keep?: boolean }) {
  const { upgrade, mine, options } = draft;
  if (!me || !mine) return null;
  const sr = d.gameMode === "sr";
  if (upgrade?.delta !== undefined) {
    const how = upgrade.source === "team" ? "Ask {name}'s player to trade" : upgrade.source === "bench" ? "Grab {name} from the bench" : "Consider {name}";
    return (
      <div className="draft-advice">
        <Icon name="swap" size={16} />
        <p>
          <strong>{tf(how, { name: upgrade.name })}.</strong> {tf("{delta} {rate} over {name}.", { delta: signedPct(upgrade.delta), rate: tx(rateName(d.gameMode)).toLowerCase(), name: me.name })}
        </p>
      </div>
    );
  }
  if (!keep || !options.some((o) => o.source !== "you")) return null;
  return (
    <div className="draft-advice">
      <Icon name="check" size={16} />
      <p>
        <strong>{tf("Keep {name}.", { name: me.name })}</strong> {tx(sr ? "It's among the strongest picks for this role." : "Nothing available is clearly better.")}
      </p>
    </div>
  );
}

export function ChampSelectHelper({ d, cs, draft, team, me, onPick, onHover }: { d: Derived; cs: ChampSelectState; draft: Draft; team: Champion[]; me?: Champion; onPick: (id: string) => void; onHover: (c?: Champion) => void }) {
  const mode = d.gameMode;
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const favorites = useApp((s) => s.settings.favorites);
  const rows = useApp((s) => s.tierLists[mode]?.rows);
  const { position, role, options, mine, upgrade } = draft;
  const openPool = mode === "sr" || mode === "arena";

  const yours = useMemo(
    () => (data ? yourChampions({ data, favorites, history: historyForMode(history, mode), mode, rows, position, team, me, available: openPool ? undefined : [...cs.bench, ...(cs.offers ?? []), ...team], limit: openPool ? 5 : Infinity }) : []),
    [data, favorites, history, mode, rows, position, team, me, cs.bench, cs.offers, openPool],
  );

  const columns = useMemo<Column[]>(() => {
    const record = new Map(yours.map((y) => [y.champion.id, y.record]));
    const full = (o: PickOption): Row => ({ ...o, record: record.get(o.id), fit: o.champ && o.source !== "team" ? fitSentence(pickImpact(team, me, o.champ, mode).summary) : "" });
    const from = (source: PickOption["source"]) => options.filter((o) => o.source === source).map(full);
    const rate = tx(rateName(mode));
    const ranked = tf("Ranked by {source}", { source: TIER_SOURCE[mode].name });
    const source = mode === "sr" ? `${ranked} · ${TIER_SOURCE[mode].note}` : ranked;
    if (!openPool)
      return [
        ...(cs.offers?.length && !me ? [{ id: "cards", title: tx("Your cards"), hint: rate, rows: from("card"), empty: "" }] : []),
        { id: "bench", title: tx("On the bench"), hint: rate, rows: from("bench"), empty: tx("Rerolls and bench picks show up here.") },
        { id: "team", title: tx("Teammate trades"), hint: source, rows: from("team"), empty: tx("Your teammates' champions show up here.") },
      ].filter((c, i, all) => c.rows.length || all.length < 3 || i > 1);
    const mineList: Column = {
      id: "yours",
      title: tx("Your champions"),
      hint: role ? tf("{rate} as {role}", { rate, role }) : rate,
      rows: yours.map((y) => ({ id: y.champion.id, name: y.champion.name, champ: y.champion, source: "pool", row: y.row, record: y.record, fit: fitSentence(y.fit), delta: y.row && mine ? y.row.winRate - mine.winRate : undefined })),
      empty: role ? tf("None of your favourites is played {role}. Star a champion to see it here.", { role }) : tx("Star a champion to see it here."),
    };
    return [
      mineList,
      mode === "arena"
        ? { id: "team", title: tx("Your duo"), hint: source, rows: from("team"), empty: tx("Your duo partner's pick shows up here.") }
        : { id: "best", title: role ? tf("Best {role} picks", { role }) : tx("Best picks"), hint: source, rows: from("pool"), empty: tx("No tier data for this role yet."), needsStats: true },
    ];
  }, [yours, options, team, me, mine, mode, role, openPool, cs.offers]);

  const keep = !columns.some((c) => c.rows.some((o) => (o.delta ?? 0) >= EVEN));

  return (
    <section className="draft-picks" aria-label={tx("Suggested picks")}>
      {(mode !== "sr" || !cs.me) && <Recommendation d={d} draft={draft} me={me} keep={keep} />}
      <div className="draft-columns" onMouseLeave={() => onHover()}>
        {columns.map((c) => (
          <section key={c.id} className="section" aria-labelledby={`draft-${c.id}`}>
            <header className="section-head">
              <h2 className="section-title" id={`draft-${c.id}`}>
                {c.title}
              </h2>
              <span className="draft-hint draft-column-hint" title={tx(TIER_SOURCE[mode].note)}>
                {c.hint}
              </span>
            </header>
            <div className="panel card-flush">
              {c.rows.length ? (
                <ul className="rows">
                  {c.rows.map((o) => (
                    <PickRow key={o.id} o={o} d={d} best={upgrade?.id === o.id} onPick={onPick} onHover={onHover} />
                  ))}
                </ul>
              ) : c.needsStats && !rows ? (
                <StatsProblem d={d} />
              ) : (
                <p className="draft-none">{c.empty}</p>
              )}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
