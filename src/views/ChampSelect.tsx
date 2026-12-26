import { useMemo, useState } from "react";
import { MODE_LABEL, actions, useApp, type ChampSelectState, type Derived } from "../app/store";
import { analyzeComp } from "../engine/comp";
import { opggPosition } from "../engine/sources/opgg";
import { POSITION_LABEL } from "../engine/sources/tierlists";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { ChampionPicker } from "../ui/ChampionPicker";
import { ChampionSearch } from "../ui/ChampionSearch";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { PageHeader } from "../ui/PageHeader";
import { PickingIcon } from "../ui/PickingIcon";
import { RoleTag } from "../ui/RoleIcon";
import { SectionTabs } from "../ui/SectionTabs";
import { BuildView } from "./Build";
import { ChampSelectHelper, Recommendation, useDraft } from "./ChampSelectHelper";
import { ChampSelectPick } from "./ChampSelectPick";
import { ChampSelectScout } from "./ChampSelectScout";
import { DamageBar, DamageLegend, TeamDetails } from "./TeamComp";
import "./champ-select.css";

type Mate = NonNullable<ChampSelectState["mates"]>[number];
type Panel = "pick" | "build" | "picks";

const matesOf = (cs: ChampSelectState): Mate[] => cs.mates ?? cs.team.map((champion) => ({ champion, isMe: champion.id === cs.me?.id }));

function MateSlot({ mate }: { mate: Mate }) {
  const streamer = useApp((s) => s.settings.streamerMode);
  const champion = mate.champion ?? mate.hover;
  const role = opggPosition(mate.position);
  const name = !streamer && !mate.isMe && mate.riotId ? mate.riotId.split("#")[0] : "";
  const note = [mate.isMe && tx("You"), role ? tx(POSITION_LABEL[role]) : name].filter(Boolean).join(" · ");
  const maybe = !mate.champion && !!mate.hover;
  return (
    <li className={`draft-mate ${mate.isMe ? "is-me" : ""} ${mate.champion ? "" : "is-open"}`} data-champion={champion?.id}>
      <span className="draft-mate-icon" title={maybe ? tx("Hovering, not locked in yet") : undefined}>
        {champion ? <GameIcon src={champion.icon} name={champion.name} size={44} round /> : <PickingIcon size={44} round />}
        {maybe && (
          <span className="draft-maybe" role="img" aria-label={tx("Hovering, not locked in yet")}>
            ?
          </span>
        )}
      </span>
      <span className="draft-mate-text">
        <span className="draft-mate-name">{champion?.name ?? tx("Picking…")}</span>
        {note && (
          <span className="draft-mate-note">
            <RoleTag position={mate.position}>{note}</RoleTag>
          </span>
        )}
      </span>
    </li>
  );
}

let detailsOpen = false;

function TeamStrip({ mates, team, me, mode, candidate, choosing }: { mates: Mate[]; team: Champion[]; me?: Champion; mode: Derived["gameMode"]; candidate?: Champion; choosing: boolean }) {
  const [open, setOpen] = useState(detailsOpen);
  const profile = useMemo(() => analyzeComp(team, mode), [team, mode]);
  const toggle = () => {
    detailsOpen = !open;
    setOpen(!open);
  };
  return (
    <section className="panel draft-team" aria-label={tx("Your team")}>
      <ul className="draft-mates">
        {mates.map((m, i) => (
          <MateSlot key={i} mate={m} />
        ))}
      </ul>
      <div className="draft-damage">
        <span className="draft-hint">{tx("Damage")}</span>
        {profile.count > 0 ? <DamageLegend p={profile} /> : <span className="draft-hint">{tx("No picks yet")}</span>}
        <DamageBar p={profile} label={tx("Your team damage")} />
        <button type="button" className="btn btn-ghost btn-sm draft-more" aria-expanded={open} onClick={toggle}>
          {tx("Team details")}
          <Icon name="chevronDown" size={14} />
        </button>
      </div>
      {open && <TeamDetails mode={mode} team={team} me={me} candidate={candidate} hint={choosing} />}
    </section>
  );
}

function SampleControls({ cs, taken }: { cs: ChampSelectState; taken: string[] }) {
  const champions = useApp((s) => s.data?.champions);
  const [browse, setBrowse] = useState(false);
  if (!champions) return null;
  const locked = cs.me;
  const status = locked ? tf("Locked in: {name}", { name: locked.name }) : cs.hover ? tf("Hovering {name}", { name: cs.hover.name }) : tx("Picking: nothing hovered");
  return (
    <div className="draft-sample" role="group" aria-label={`${tx("Demo controls")}. ${status}`}>
      {!locked && (
        <>
          <ChampionSearch className="draft-sample-search" champions={champions} exclude={taken} current={cs.hover} placeholder="Hover a champion" label={tx("Hover a champion (demo)")} onPick={(c) => actions.demoHover(c.id)} />
          <button type="button" className="icon-btn" onClick={() => setBrowse(true)} aria-label={tx("Pick from all champions")} title={tx("Pick from all champions")}>
            <Icon name="grid" size={16} />
          </button>
          <button type="button" className="btn" disabled={!cs.hover} onClick={() => actions.demoLockIn()}>
            {tx("Lock in")}
          </button>
        </>
      )}
      {(cs.hover || locked) && (
        <button type="button" className="btn btn-ghost" onClick={() => actions.demoResetPick()} title={tx("Reset champ select")}>
          {tx("Start over")}
        </button>
      )}
      {browse && (
        <ChampionPicker
          title={tx("Hover a champion")}
          champions={champions}
          exclude={taken}
          onPick={(c) => {
            setBrowse(false);
            actions.demoHover(c.id);
          }}
          onClose={() => setBrowse(false)}
        />
      )}
    </div>
  );
}

const PANELS: Array<{ id: Panel; label: string }> = [
  { id: "pick", label: "Your pick" },
  { id: "build", label: "Full build" },
  { id: "picks", label: "Other picks" },
];

export function ChampSelectLive({ d, cs }: { d: Derived; cs: ChampSelectState }) {
  const previewing = useApp((s) => s.explore.source === "manual" && !!s.explore.champion);
  const sample = useApp((s) => s.demoStage === "champselect");
  const [panel, setPanel] = useState<Panel>("pick");
  const [candidate, setCandidate] = useState<Champion>();
  const mates = useMemo(() => matesOf(cs), [cs]);
  const team = useMemo(() => mates.map((m) => m.champion ?? m.hover).filter((c): c is Champion => !!c), [mates]);
  const mine = cs.me ?? cs.hover;
  const draft = useDraft(d, cs, team, mine);
  const champ = d.baseChampion;
  const preview = previewing && !!champ && champ.id !== mine?.id;
  const shown: Panel = !mine && !previewing ? "picks" : panel;
  const state = preview ? "Preview" : cs.me ? "Locked in" : "Hovering";
  const swaps = d.gameMode === "aram" || d.gameMode === "mayhem";

  const open = (id: string) => {
    if (!sample || !actions.demoHover(id)) actions.setExploreChampion(id);
    setCandidate(undefined);
    setPanel("pick");
  };

  return (
    <div className="view view-draft">
      <PageHeader title="Champ select" sub={[tx(MODE_LABEL[d.gameMode]), sample && tx("Sample, nothing reaches League")].filter(Boolean).join(" · ")}>
        {sample && <SampleControls cs={cs} taken={team.filter((c) => c.id !== mine?.id).map((c) => c.id)} />}
      </PageHeader>
      <TeamStrip mates={mates} team={team} me={mine} mode={d.gameMode} candidate={candidate} choosing={shown === "picks"} />
      <div className="draft-main">
        {(mine || previewing) && <SectionTabs<Panel> idPrefix="draft" label="Champ select" sections={PANELS} value={shown} onChange={setPanel} />}
        {shown === "picks" ? (
          <ChampSelectHelper d={d} cs={cs} draft={draft} team={team} me={mine} onPick={open} onHover={setCandidate} />
        ) : shown === "build" ? (
          <BuildView d={d} embedded />
        ) : (
          champ && (
            <ChampSelectPick d={d} champ={champ} state={state} draft={draft} back={preview ? mine : undefined}>
              {swaps && !preview && draft.upgrade && <Recommendation d={d} draft={draft} me={mine} />}
            </ChampSelectPick>
          )
        )}
      </div>
      <ChampSelectScout />
    </div>
  );
}
