import { useState, type ReactNode } from "react";
import { MODE_LABEL, actions, useApp, type Derived } from "../app/store";
import { t, tf } from "../i18n";
import { Empty, Spinner } from "../ui/controls";
import { clock } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { SectionTabs } from "../ui/SectionTabs";
import { LiveOffers } from "./Augments";
import { BuildView } from "./Build";
import { ChampSelectLive } from "./ChampSelect";
import { EnemyTeam, GamePlan, PlayersPanel, WhatChanged } from "./Enemies";
import { BuildPath } from "./liveParts";
import { NextPicks } from "./NextPicks";
import { ShopCard } from "./ShopCard";
import "./live.css";

type LiveSection = "live-now" | "live-players" | "live-build";

const NOW = { id: "live-now", label: "Game" } as const;
const PLAYERS = { id: "live-players", label: "Players" } as const;
const BUILD = { id: "live-build", label: "Build and runes" } as const;
const EARLY_S = 120;

let lastSection: LiveSection | undefined;

function Head({ d }: { d: Derived }) {
  const game = d.game!;
  const sample = d.mode === "demo";
  const champion = game.meUnknown ? undefined : d.baseChampion;
  const state = t(game.loading ? "Loading screen" : sample ? "Sample game" : "In game");
  const facts = [champion && state, !game.loading && clock(game.gameTime), t(MODE_LABEL[d.gameMode])];
  return (
    <header className="lg-head">
      {champion && <GameIcon src={champion.icon} name={champion.name} size={44} round />}
      <div className="lg-head-text">
        <h1>{champion?.name ?? state}</h1>
        <p className="tnum">{facts.filter(Boolean).join(" · ")}</p>
      </div>
      {game.me.dead && (
        <p className="lg-dead" role="status">
          <strong>{game.respawnIn ? tf("Dead for {n} s.", { n: game.respawnIn }) : t("You're dead.")}</strong> {t("You can shop now.")}
        </p>
      )}
      {sample && (
        <button type="button" className="btn btn-sm" onClick={() => actions.setDemo(false)}>
          {t("Close sample game")}
        </button>
      )}
    </header>
  );
}

function Now({ d }: { d: Derived }) {
  const game = d.game!;
  const early = game.loading || game.gameTime < EARLY_S;
  return (
    <>
      {d.picks ? <NextPicks d={d} /> : <ShopCard d={d} />}
      {early && <GamePlan d={d} />}
      {!game.meUnknown && (
        <>
          <EnemyTeam d={d} />
          <BuildPath plan={d.plan} />
        </>
      )}
      <WhatChanged />
    </>
  );
}

function InGameLive({ d }: { d: Derived }) {
  const playersFirst = useApp((s) => s.settings.liveOrder === "players");
  const sections = playersFirst ? [PLAYERS, NOW, BUILD] : [NOW, PLAYERS, BUILD];
  const [section, setSectionState] = useState<LiveSection>(() => lastSection ?? sections[0].id);
  const setSection = (s: LiveSection) => {
    lastSection = s;
    setSectionState(s);
    const scroller = document.querySelector<HTMLElement>(".live-game")?.closest<HTMLElement>("main.content");
    const tabs = document.querySelector<HTMLElement>(".live-game .sec-tabs");
    if (scroller && tabs && scroller.scrollTop > tabs.offsetTop) scroller.scrollTop = tabs.offsetTop;
  };
  const body: Record<LiveSection, () => ReactNode> = {
    "live-now": () => <Now d={d} />,
    "live-players": () => <PlayersPanel d={d} />,
    "live-build": () => <BuildView d={d} embedded />,
  };
  return (
    <div className="view view-live live-game">
      <Head d={d} />
      <LiveOffers d={d} />
      <SectionTabs label="Live game sections" idPrefix="lt" panels sections={sections} value={section} onChange={setSection} />
      <div key={section} id={section} className="lg-panel" role="tabpanel" aria-labelledby={`lt-${section}-tab`}>
        {body[section]()}
      </div>
    </div>
  );
}

function NoGame() {
  const starting = useApp((s) => !!s.clientInfo?.phase && ["GameStart", "InProgress", "Reconnect"].includes(s.clientInfo.phase));
  return (
    <div className="view view-live">
      <div className="panel">
        {starting ? (
          <div className="empty live-wait" role="status">
            <Spinner size={20} />
            <div className="empty-text">
              <div className="empty-title">{t("The game is loading…")}</div>
              <div className="empty-body">{t("Your first buy and both teams show here once the loading screen is up.")}</div>
            </div>
          </div>
        ) : (
          <Empty
            title="No game right now"
            icon="play"
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={() => actions.setTab("home")}>
                  {t("Back to Play")}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => actions.setDemo(true)}>
                  {t("Open a sample game")}
                </button>
              </>
            }
          >
            This page opens by itself when champ select starts or a game loads.
          </Empty>
        )}
      </div>
    </div>
  );
}

export function LiveGameView({ d }: { d: Derived }) {
  const cs = useApp((s) => s.champSelect);
  if ((d.mode === "live" || d.mode === "demo") && d.game && !cs) return <InGameLive d={d} />;
  lastSection = undefined;
  if (cs) return <ChampSelectLive d={d} cs={cs} />;
  return <NoGame />;
}
