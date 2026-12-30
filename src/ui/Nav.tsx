import { useEffect, type CSSProperties } from "react";
import { actions, gameHasOwnWindow, liveTabAvailable, sectionOf, useApp, useDerived, useLookup, type Section, type Tab } from "../app/store";
import { rankLabel } from "../engine/sources/opggProfile";
import { t, tf } from "../i18n";
import { displayPatch } from "./format";
import { Icon, type IconName } from "./icons";
import { useLeagueClientConnected } from "./ImportToLeague";
import { Skeleton } from "./controls";
import { ProfileIcon, useMe } from "./Me";
import { RankCrest } from "./RankCrest";
import { SectionTabs } from "./SectionTabs";
import { fadeOver } from "./motion";
import { Logo, dragWindow } from "./TopBar";
import { UpdateButton } from "./Update";

const ENTRIES: Array<{ section: Section; tab: Tab; label: string; icon: IconName }> = [
  { section: "play", tab: "home", label: "Play", icon: "play" },
  { section: "champions", tab: "build", label: "Champions", icon: "user" },
  { section: "matches", tab: "history", label: "Matches", icon: "history" },
  { section: "overlay", tab: "overlays", label: "Overlay", icon: "layers" },
  { section: "settings", tab: "settings", label: "Settings", icon: "settings" },
];

const openTab = (tab: Tab) => fadeOver(() => actions.setTab(tab));

const BUSY = ["ChampSelect", "GameStart", "InProgress", "Reconnect"];

function useAccountSync() {
  const connected = useLeagueClientConnected();
  const phase = useApp((s) => s.clientInfo?.phase ?? "");
  const busy = BUSY.includes(phase);
  useEffect(() => {
    if (connected && !busy) void actions.syncAccount().catch(() => {});
  }, [connected, busy, phase]);
  return connected;
}

function MyAccount() {
  const me = useMe();
  const rank = me?.account?.ranks[0];
  const syncing = useApp((s) => s.syncing);
  if (!me && syncing)
    return (
      <div className="side-me" role="status" aria-label={t("Loading")}>
        <Skeleton w={36} h={36} round />
        <span className="skel-lines side-label">
          <Skeleton w={84} h={12} />
          <Skeleton w={64} h={10} />
        </span>
      </div>
    );
  return (
    <button type="button" className="side-me" onClick={() => openTab("home")} title={me ? `${me.name}${me.tag}` : t("Not signed in")}>
      <span className="side-me-face">
        <ProfileIcon me={me} size={36} />
        {rank && <RankCrest tier={rank.tier} size={28} />}
      </span>
      <span className="side-me-text side-label">
        <strong>{me?.name ?? t("Not signed in")}</strong>
        <small>{!me ? t("Open League to load your profile") : rank ? rankLabel(rank).replace(rank.tier, t(rank.tier)) : me.account ? t("Unranked") : me.region}</small>
      </span>
    </button>
  );
}

function Status() {
  const inGame = useApp((s) => !!s.live && !s.live.ended);
  const preview = useApp((s) => !!s.demoStage);
  const picking = useApp((s) => !!s.champSelect);
  const connected = useAccountSync();
  const version = useApp((s) => s.data?.version);
  const details = useApp(gameHasOwnWindow);
  const [state, label] = inGame
    ? ["game", "In game"]
    : preview
      ? ["preview", "Sample game"]
      : picking
        ? ["champselect", "Champ select"]
        : connected
          ? ["open", "League open"]
          : ["closed", "League closed"];
  const body = (
    <>
      <span className="side-dot" aria-hidden="true" />
      <span className="side-status-text">{t(label)}</span>
      {version && (
        <span className="side-patch">
          <span className="side-label">{t("Patch")} </span>
          {displayPatch(version)}
        </span>
      )}
    </>
  );
  return details ? (
    <button type="button" className="side-status" data-state={state} title={t("Show it in this window")} onClick={() => openTab("live")}>
      {body}
    </button>
  ) : (
    <div className="side-status" data-state={state} title={t(label)}>
      {body}
    </div>
  );
}

export function Nav() {
  const ready = useApp((s) => s.status === "ready");
  const tab = useApp((s) => s.tab);
  const offered = useApp((s) => s.offered.length + s.statCards.length);
  const playTab = useApp((s): Tab => (liveTabAvailable(s) && (offered > 0 || !gameHasOwnWindow(s)) ? "live" : "home"));
  const current = sectionOf(tab);
  return (
    <aside className="side" onMouseDown={dragWindow}>
      <Logo />
      {!ready && (
        <div className="side-nav side-wait" aria-hidden="true">
          {ENTRIES.map((e, i) => (
            <span key={e.section}>
              <Skeleton w={20} h={20} />
              <Skeleton w={60 + ((i * 17) % 34)} h={11} className="side-wait-text" />
            </span>
          ))}
        </div>
      )}
      {ready && (
        <>
          <nav className="side-nav" aria-label={t("Pages")} style={{ "--at": ENTRIES.findIndex((e) => e.section === current) } as CSSProperties}>
            <span className="side-marker" aria-hidden="true">
              <i key={current} />
            </span>
            {ENTRIES.map((e) => {
              const active = e.section === current;
              const count = e.section === "play" && offered && tab !== "live" ? offered : 0;
              return (
                <button
                  key={e.section}
                  type="button"
                  className={`side-item ${active ? "active" : ""}`}
                  data-section={e.section}
                  aria-current={active ? "page" : undefined}
                  onClick={() => openTab(e.section === "play" ? playTab : e.tab)}
                >
                  <Icon name={e.icon} size={18} />
                  <span className="side-label">{t(`${e.label}||nav`)}</span>
                  {count > 0 && (
                    <span className="badge badge-gold side-count" aria-label={tf("{n} augments offered", { n: count })}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          <UpdateButton />
          <MyAccount />
          <Status />
        </>
      )}
    </aside>
  );
}

const CHAMPION_TABS: Array<{ id: Tab; label: string }> = [
  { id: "build", label: "Champions" },
  { id: "tiers", label: "Tier list" },
  { id: "pool", label: "Your pool" },
  { id: "augments", label: "Augments" },
];

export function ChampionsTabs({ augments }: { augments: boolean }) {
  const tab = useApp((s) => s.tab);
  const derived = useDerived();
  const lookup = useLookup();
  const mode = lookup ? "explore" : derived.mode;
  const baseChampion = lookup ? lookup.champion : derived.baseChampion;
  const onChampionPage = tab === "build" || tab === "guide";
  if (sectionOf(tab) !== "champions" || (onChampionPage && baseChampion)) return null;
  const open = (next: Tab) =>
    fadeOver(() => {
      if (next === "build" && mode === "explore") actions.setExploreChampion("");
      actions.setTab(next);
    });
  return (
    <div className="page-tabs">
      <SectionTabs<Tab> sections={CHAMPION_TABS.filter((x) => x.id !== "augments" || augments || tab === "augments")} value={onChampionPage ? "build" : tab} onChange={open} label="Champion pages" idPrefix="champions" />
    </div>
  );
}

