import { useEffect, useMemo, useState } from "react";
import { actions, matchupKey, useApp } from "../app/store";
import { GOOD, POOL_SIZE, bestSwap, poolCandidates, poolReport, startPool, usualPosition, type PoolInput } from "../engine/championPool";
import { rowsForPosition, type TierPosition } from "../engine/sources/tierlists";
import type { Champion } from "../engine/types";
import { t, tf } from "../i18n";
import { ChampionPicker } from "../ui/ChampionPicker";
import { GameIcon } from "../ui/GameIcon";
import { PageHeader } from "../ui/PageHeader";
import { ROLE_LABEL, RoleFilter, TurnOnStats, showRole } from "../ui/championControls";
import { Empty, Segmented, Spinner } from "../ui/controls";
import { pct } from "../ui/format";
import { Icon } from "../ui/icons";
import { openBuild } from "./Home";
import "./championPool.css";

const SHOWN = 12;
const LANE: Record<TierPosition, string> = { top: "top laners", jungle: "junglers", mid: "mid laners", adc: "bot laners", support: "supports" };

const names = (list: Champion[]) => list.slice(0, 4).map((c) => c.name).join(", ");

export function ChampionPoolView() {
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const favorites = useApp((s) => s.settings.favorites);
  const pools = useApp((s) => s.settings.pools);
  const webStats = useApp((s) => s.settings.webStats);
  const list = useApp((s) => s.tierLists.sr);
  const matchups = useApp((s) => s.matchups);
  const [picked, setRole] = useState<TierPosition>();
  const [adding, setAdding] = useState(false);
  const [show, setShow] = useState<"all" | "open">("all");
  const [more, setMore] = useState(false);
  const role = picked ?? usualPosition(history, data);
  const rows = list?.rows;

  useEffect(() => {
    void actions.loadTierList("sr");
  }, [webStats]);

  const pool = useMemo(() => {
    if (!data || !rows) return [];
    return (pools[role] ?? startPool({ data, rows, position: role, history, favorites })).flatMap((id) => data.championsById.get(id) ?? []).slice(0, POOL_SIZE);
  }, [data, rows, pools, role, history, favorites]);
  const candidates = useMemo(() => (data && rows ? poolCandidates({ data, rows, position: role, history, favorites, pool }) : []), [data, rows, role, history, favorites, pool]);
  const wanted = useMemo(() => [...pool, ...candidates], [pool, candidates]);
  const wantedIds = wanted.map((c) => c.id).join();

  useEffect(() => {
    let live = true;
    void (async () => {
      for (const id of wantedIds.split(",").filter(Boolean)) {
        if (!live) return;
        await actions.loadMatchups(id, role);
      }
    })();
    return () => {
      live = false;
    };
  }, [wantedIds, role, webStats]);

  const input = useMemo<PoolInput | undefined>(
    () => (data && rows ? { data, rows, position: role, matchups: Object.fromEntries(wanted.map((c) => [c.id, matchups[matchupKey(c.id, role)]?.rows])) } : undefined),
    [data, rows, role, wanted, matchups],
  );
  const report = useMemo(() => input && poolReport(pool, input), [pool, input]);
  const missing = pool.filter((c) => !input?.matchups[c.id]?.length);
  const swap = useMemo(() => (input && !missing.length ? bestSwap(pool, candidates, input) : undefined), [pool, candidates, input, missing.length]);

  if (!data) return null;
  const save = (next: Champion[]) => void actions.updateSettings({ pools: { ...pools, [role]: next.map((c) => c.id) } });
  const usual = new Map(rowsForPosition(rows ?? [], role).map((r) => [r.championKey, r.winRate]));
  const status = (c: Champion) => matchups[matchupKey(c.id, role)]?.status;
  const loading = wanted.some((c) => (status(c) ?? "loading") === "loading");
  const failed = missing.filter((c) => status(c) === "error");
  const retry = async () => {
    for (const c of failed) await actions.loadMatchups(c.id, role, true);
  };
  const known = report?.foes.filter((f) => f.answers.length) ?? [];
  const foes = show === "open" ? known.filter((f) => !f.covered) : known;
  const shown = more ? foes : foes.slice(0, SHOWN);

  return (
    <div className="view view-pool">
      <PageHeader title="Champion pool" sub="Three champions are enough if they cover each other's bad matchups." />
      <RoleFilter
        value={role}
        onChange={(r) => {
          setRole(r);
          setMore(false);
        }}
      />
      {!webStats ? (
        <Empty icon="power" title="Live stats are off" action={<TurnOnStats />}>
          {t("The pool needs matchup numbers from OP.GG.")}
        </Empty>
      ) : !rows?.length ? (
        list?.status === "error" ? (
          <Empty
            icon="info"
            title="Couldn't load the matchups"
            action={
              <button type="button" className="btn btn-primary" onClick={() => void actions.loadTierList("sr", true)}>
                {t("Try again")}
              </button>
            }
          />
        ) : (
          <p className="cp-wait" role="status">
            <Spinner /> {t("Loading")}
          </p>
        )
      ) : (
        <>
          <section className="panel cp-top" aria-label={t("Your pool")}>
            <ul className="cp-pool">
              {pool.map((c) => {
                const rate = usual.get(c.id);
                return (
                  <li key={c.id}>
                    <button type="button" className="cp-champ" onClick={() => {
                        openBuild(c.id, "sr");
                        showRole(c.id, role);
                      }} aria-label={tf("{name}: open build", { name: c.name })}>
                      <GameIcon src={c.icon} name={c.name} size={56} round />
                      <strong>{c.name}</strong>
                      <span className="row-note tnum">{rate === undefined ? t("Rare here") : tf("{wr} win rate", { wr: pct(rate, 1) })}</span>
                    </button>
                    <button type="button" className="icon-btn icon-btn-sm cp-drop" aria-label={tf("Remove {name}", { name: c.name })} title={tf("Remove {name}", { name: c.name })} onClick={() => save(pool.filter((x) => x !== c))}>
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                );
              })}
              {pool.length < POOL_SIZE && (
                <li>
                  <button type="button" className="cp-champ cp-add" onClick={() => setAdding(true)}>
                    <span aria-hidden="true">
                      <Icon name="plus" size={20} />
                    </span>
                    <strong>{t("Add champion")}</strong>
                  </button>
                </li>
              )}
            </ul>
            <div className="cp-cover">
              {known.length && missing.length === failed.length ? (
                <>
                  <b>{pct(report!.coverage)}</b>
                  <span>{tf("of {lane} lose to someone in your pool", { lane: t(LANE[role]) })}</span>
                  <span className="cp-track" aria-hidden="true">
                    <i style={{ width: pct(report!.coverage) }} />
                  </span>
                </>
              ) : (
                missing.length === failed.length && failed.length > 0 ? null : (
                  <span className="row-note" role="status">
                    {t(pool.length ? "Loading matchups" : "Add your first champion to see what it covers.")}
                  </span>
                )
              )}
              {failed.length > 0 && (
                <span className="cp-failed row-note" role="status">
                  {tf("No matchup numbers for {names}.", { names: names(failed) })}
                  <button type="button" className="btn btn-sm" onClick={() => void retry()}>
                    {t("Try again")}
                  </button>
                </span>
              )}
            </div>
          </section>
          {swap ? (
            <section className="panel cp-swap" aria-label={t("Best change")}>
              <span className="cp-faces">
                {swap.out && (
                  <>
                    <GameIcon src={swap.out.icon} name={swap.out.name} size={36} round />
                    <Icon name="chevron" size={16} />
                  </>
                )}
                <GameIcon src={swap.in.icon} name={swap.in.name} size={36} round />
              </span>
              <span className="row-main">
                <strong>{swap.out ? tf("{b} instead of {a} covers {now}", { a: swap.out.name, b: swap.in.name, now: pct(swap.coverage) }) : tf("Adding {name} covers {now}", { name: swap.in.name, now: pct(swap.coverage) })}</strong>
                {swap.gains.length > 0 && <span className="row-note">{tf("New good matchups: {names}", { names: names(swap.gains) })}</span>}
              </span>
              <button type="button" className="btn" onClick={() => save(swap.out ? pool.map((c) => (c === swap.out ? swap.in : c)) : [...pool, swap.in])}>
                {t(swap.out ? "Swap" : "Add")}
              </button>
            </section>
          ) : (
            loading &&
            known.length > 0 && (
              <p className="cp-wait row-note" role="status">
                <Spinner size={14} /> {t("Checking other champions")}
              </p>
            )
          )}
          {known.length > 0 && (
            <section className="section" aria-labelledby="cp-foes">
              <header className="section-head">
                <h2 className="section-title" id="cp-foes">
                  {t("Who you meet, and who to pick")}
                </h2>
                <Segmented
                  label={t("Show")}
                  value={show}
                  options={[
                    { value: "all", label: "All" },
                    { value: "open", label: "No good answer" },
                  ]}
                  onChange={setShow}
                />
              </header>
              {foes.length ? (
                <div className="panel card-flush">
                  <table className="table cp-table">
                    <thead>
                      <tr>
                        <th>{t("Enemy")}</th>
                        {pool.map((c) => (
                          <th key={c.id} className="num">
                            {c.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((f) => (
                        <tr key={f.champion.id}>
                          <td>
                            <span className="cp-foe">
                              <GameIcon src={f.champion.icon} name={f.champion.name} size={32} round />
                              <span>
                                <strong>{f.champion.name}</strong>
                                <span className="row-note tnum">{tf("{n} of games", { n: pct(f.share, 1) })}</span>
                              </span>
                            </span>
                          </td>
                          {pool.map((c) => {
                            const a = f.answers.find((x) => x.champion.id === c.id);
                            return (
                              <td key={c.id} className="num" data-best={f.covered && a === f.answers[0]} title={a && tf("{n} games", { n: a.games.toLocaleString("en-US") })}>
                                {a ? <span className={a.winRate >= GOOD ? "ok" : a.winRate <= 1 - GOOD ? "bad" : ""}>{pct(a.winRate, 1)}</span> : "–"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="panel home-empty">{t("Your pool has a good answer to everyone here.")}</p>
              )}
              {foes.length > SHOWN && (
                <button type="button" className="btn btn-ghost btn-sm cp-more" onClick={() => setMore((on) => !on)}>
                  {more ? t("Show less") : tf("Show all {n}", { n: foes.length })}
                </button>
              )}
              <p className="row-note">{tf("OP.GG, Emerald+, as {role}. Rare matchups are pulled toward the champion's usual win rate.", { role: t(ROLE_LABEL[role]) })}</p>
            </section>
          )}
        </>
      )}
      {adding && (
        <ChampionPicker
          title={t("Add a champion")}
          champions={data.champions}
          exclude={pool.map((c) => c.id)}
          onClose={() => setAdding(false)}
          onPick={(c) => {
            setAdding(false);
            save([...pool, c]);
          }}
        />
      )}
    </div>
  );
}
