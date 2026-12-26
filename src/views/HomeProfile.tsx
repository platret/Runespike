import { useMemo, useState } from "react";
import { actions, myOpggLink, useApp } from "../app/store";
import { openUrl } from "../bridge";
import { profileTotals } from "../engine/profile";
import { rankLabel, type RankEntry } from "../engine/sources/opggProfile";
import type { MatchRecord } from "../engine/types";
import { t, tf } from "../i18n";
import { ProfileIcon, useMe } from "../ui/Me";
import { RankCrest } from "../ui/RankCrest";
import { toast } from "../ui/Toasts";
import { pct, relativeDate } from "../ui/format";
import { Icon } from "../ui/icons";
import { Skeleton } from "../ui/controls";
import { copyOpggLink } from "../ui/opggLink";
import { ratioText, resultWord, wl } from "./profileParts";

const ART = "https://ddragon.leagueoflegends.com/cdn/img/champion";
const RECENT = 20;

function Queue({ label, rank }: { label: string; rank?: RankEntry }) {
  return (
    <div className="hp-tile" role="group" aria-label={t(label)}>
      <RankCrest tier={rank?.tier} size={60} />
      <div className="hp-tile-text">
        <span className="hp-label">{t(label)}</span>
        <strong>{rank ? rankLabel(rank).replace(rank.tier, t(rank.tier)) : t("Unranked")}</strong>
        {rank && <span className="hp-note tnum">{rank.losses ? `${wl(rank.wins, rank.losses)} · ${rank.winRate}%` : tf("{n} wins", { n: rank.wins })}</span>}
      </div>
    </div>
  );
}

function Recent({ games }: { games: MatchRecord[] }) {
  const totals = useMemo(() => profileTotals(games), [games]);
  return (
    <div className="hp-tile hp-recent" role="group" aria-label={tf("Last {n} games", { n: games.length })}>
      <div className="hp-tile-text">
        <span className="hp-label">{tf("Last {n} games", { n: games.length })}</span>
        <strong className="tnum">
          {wl(totals.wins, totals.losses)} · {pct(totals.winRate)}
        </strong>
        <span className="hp-note tnum">{tf("{kda} KDA", { kda: ratioText(totals.kda) })}</span>
      </div>
      <ol className="hp-form" aria-label={t("Newest game first")}>
        {games.map((m) => (
          <li key={m.id} data-win={m.result === "Win"} title={resultWord(m.result === "Win")} />
        ))}
      </ol>
    </div>
  );
}

function Refresh() {
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    void actions
      .syncAccount()
      .catch(() => false)
      .then((ok) => toast(t(ok ? "Your profile is up to date" : "Open the League client to update your profile"), ok ? "good" : "info"))
      .finally(() => setBusy(false));
  };
  return (
    <button type="button" className="btn btn-sm hp-glass" onClick={run} disabled={busy}>
      <Icon name="refresh" size={14} />
      {t(busy ? "Updating…" : "Update")}
    </button>
  );
}

export function HomeProfile({ champion, games }: { champion: string; games: MatchRecord[] }) {
  const me = useMe();
  const opgg = useApp((s) => myOpggLink(s.settings));
  const syncing = useApp((s) => s.syncing);
  const account = me?.account;
  const rank = (queue: string) => account?.ranks.find((r) => r.queue === queue);
  const recent = games.slice(0, RECENT);
  return (
    <section className="hp" aria-label={t("Your profile")}>
      <img className="hp-splash" src={`${ART}/centered/${champion}_0.jpg`} alt="" width={1280} height={720} draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
      <div className="hp-in">
        <div className="hp-id">
          <span className="hp-icon">
            <ProfileIcon me={me} size={84} />
            {!!account?.level && <span className="hp-level tnum">{account.level}</span>}
          </span>
          <div className="hp-who">
            {me ? (
              <>
                <h1>
                  {me.name}
                  <span className="hp-tag">{me.tag}</span>
                </h1>
                <p>{[me.region, account ? tf("Updated {t}", { t: relativeDate(new Date(account.at).toISOString()) }) : t("Open the League client to load your rank")].filter(Boolean).join(" · ")}</p>
              </>
            ) : syncing ? (
              <span className="skel-lines" role="status" aria-label={t("Loading")}>
                <Skeleton w={240} h={28} />
                <Skeleton w={160} h={12} />
              </span>
            ) : (
              <>
                <h1>{t("Ready when you are")}</h1>
                <p>{t("Open the League client and sign in. Your name, rank and matches show up here.")}</p>
              </>
            )}
          </div>
          {me && (
            <div className="hp-actions">
              {opgg && !me.hidden && (
                <button type="button" className="btn btn-sm hp-glass" onClick={() => void openUrl(opgg).catch(() => copyOpggLink(opgg))}>
                  <Icon name="external" size={14} />
                  OP.GG
                </button>
              )}
              <Refresh />
            </div>
          )}
        </div>
        {(account || recent.length > 0) && (
          <div className="hp-tiles">
            {account && <Queue label="Ranked Solo/Duo" rank={rank("SOLORANKED")} />}
            {account && <Queue label="Ranked Flex" rank={rank("FLEXRANKED")} />}
            {recent.length > 0 && <Recent games={recent} />}
          </div>
        )}
      </div>
    </section>
  );
}
