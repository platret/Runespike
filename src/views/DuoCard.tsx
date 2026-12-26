import { tf, t as tx } from "../i18n";
import { useEffect, useState } from "react";
import { useApp, type Derived } from "../app/store";
import * as bridge from "../bridge";
import { OPGG_SITE, opggPosition, opggSlug, parseOpggSynergies, type OpggSynergy } from "../engine/sources/opgg";
import type { Champion } from "../engine/types";
import { GameIcon } from "../ui/GameIcon";
import { gamesText } from "../ui/OptionRow";
import { Section } from "../ui/controls";
import { pct } from "../ui/format";

type Load = OpggSynergy[] | "loading" | "error";

export function DuoCard({ d }: { d: Derived }) {
  const webOn = useApp((s) => s.settings.webStats);
  const data = useApp((s) => s.data);
  const cs = useApp((s) => s.champSelect);
  const champ = d.baseChampion;
  const pos = opggPosition(d.position);
  const arena = d.gameMode === "arena";
  const srLane: string[] | undefined = d.gameMode !== "sr" ? undefined : pos === "adc" ? ["support"] : pos === "support" ? ["bottom", "adc"] : undefined;
  const applies = !!champ && webOn && (arena || !!srLane);
  const [rows, setRows] = useState<Load>("loading");

  useEffect(() => {
    if (!applies || !champ) return;
    let alive = true;
    setRows("loading");
    // Arena: the page opens on three-player teams; duo partners are on the "duo" tab.
    const url = arena ? `${OPGG_SITE}/lol/modes/arena/${opggSlug(champ.id)}/synergies?tab=duo` : `${OPGG_SITE}/lol/champions/${opggSlug(champ.id)}/synergies`;
    void bridge
      .fetchText(url, `opgg-syn-${d.gameMode}${arena ? "-duo" : ""}-${champ.id.toLowerCase()}.html`, 6)
      .then((html) => {
        const r = parseOpggSynergies(html);
        const list = arena ? r.all : (srLane ?? []).map((l) => r[l]).find((x) => x?.length);
        if (alive) setRows(list ?? []);
      })
      .catch(() => alive && setRows("error"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applies, champ?.id, d.gameMode, pos]);

  if (!applies || !champ || rows === "error" || (Array.isArray(rows) && !rows.length)) return null;

  const game = d.game;
  const partnerLane = pos === "adc" ? "UTILITY" : "BOTTOM";
  const mates = arena ? (cs ? cs.team.filter((c) => c.id !== cs.me?.id) : (game?.allies ?? []).map((p) => p.champion)) : [game?.allies.find((p) => (p.position ?? "").toUpperCase() === partnerLane)?.champion];
  const partners = mates.filter((c): c is Champion => !!c);
  const list = Array.isArray(rows) ? rows : [];
  const minGames = arena ? 150 : 500;
  const best = list.filter((r) => r.games >= minGames).sort((a, b) => b.winRate - a.winRate).slice(0, 6);
  const fmt = (r: OpggSynergy) => `${pct(r.winRate, 1)} ${tx("win rate")}${r.avgPlace !== undefined ? ` · ${tf("avg place {n}", { n: r.avgPlace.toFixed(2) })}` : ""} · ${gamesText(r.games)} ${tx("games")}`;
  const row = (key: string, icon: string | undefined, name: string, note: string) => (
    <li key={key} className="row">
      <GameIcon src={icon} name={name} size={32} round />
      <span className="row-main">
        <span className="row-name">{name}</span>
        <span className="row-note">{note}</span>
      </span>
      {partners.some((p) => p.id === key) && <span className="badge">{tx(arena ? "On your team" : "Your partner")}</span>}
    </li>
  );

  return (
    <Section title={arena ? "Good teammates" : "Duo partners"} foldId="build.duo" className="sit" extra={<span className="bo-note">OP.GG {arena ? "Arena" : tx("bot lane")}</span>}>
      {rows === "loading" ? (
        <p className="panel dim no-margin">{tx("Loading partners…")}</p>
      ) : (
        <ul className="panel card-flush rows sit-list">
          {partners
            .filter((p) => !best.some((r) => r.championKey === p.id))
            .map((p) => {
              const known = list.find((r) => r.championKey === p.id);
              return row(p.id, p.icon, p.name, known ? fmt(known) : tx("Not enough games together for numbers"));
            })}
          {best.map((r) => {
            const c = data?.championsById.get(r.championKey);
            return row(r.championKey, c?.icon, c?.name ?? r.championKey, fmt(r));
          })}
        </ul>
      )}
    </Section>
  );
}
