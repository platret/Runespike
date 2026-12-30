import { useEffect, useMemo, useRef } from "react";
import * as bridge from "../bridge";
import { usualPace } from "../engine/pace";
import { roleOf } from "../engine/riftBaseline";
import { BOARD_VIEW_EVENT, BOARD_VIEW_REQUEST, type BoardView } from "../views/boardView";
import { boardBuilds } from "./boardBuilds";
import { boardBuy } from "./boardBuy";
import { buildBoard, matchChampions } from "./boardModel";
import { useBuffs } from "./useBuffs";
import { actions, goalNow, rolePosition, useApp, useDerived, useSpellBook } from "./store";

let latest: BoardView | null = null;
let sent = "";

export function sendBoard(view: BoardView, force = false): boolean {
  latest = view;
  const json = JSON.stringify(view);
  if (!force && json === sent) return false;
  sent = json;
  void bridge.broadcast(BOARD_VIEW_EVENT, view);
  return true;
}

export function BoardFeed() {
  const derived = useDerived();
  const data = useApp((s) => s.data);
  const settings = useApp((s) => s.settings);
  const champSelect = useApp((s) => s.champSelect);
  const playing = useApp((s) => !!s.live || s.demo);
  const profiles = useApp((s) => s.scout.profiles);
  const matchups = useApp((s) => s.matchups);
  const pairs = useApp((s) => s.pairs);
  const timeline = useApp((s) => s.timeline);
  const history = useApp((s) => s.history);
  const goal = useMemo(() => goalNow({ history, settings }), [history, settings]);
  const position = useApp(rolePosition);
  const mode = derived.gameMode;
  const tierList = useApp((s) => s.tierLists[mode]);
  const game = playing ? derived.game : null;
  const { power, picks, shop } = derived;
  const book = useSpellBook(matchChampions(champSelect, game).map((c) => c.id));
  const { champion, championStats, plan, choice, skillPlan, builds: options, buildIndex, laner, matchup } = derived;
  const builds = useMemo(
    () => (data ? boardBuilds({ gameMode: mode, champion, championStats, plan, choice, skillPlan, builds: options, buildIndex, laner, matchup }, data, settings) : undefined),
    [data, settings, mode, champion, championStats, plan, choice, skillPlan, options, buildIndex, laner, matchup],
  );
  const advice = useMemo(() => (mode === "sr" ? picks : data ? boardBuy(shop, plan, data, mode) : undefined), [mode, picks, shop, plan, data]);
  const buffs = useBuffs(game);
  const played = game?.me.champion?.id;
  const lane = mode === "sr" && game?.me.position ? roleOf(game.me.position) : undefined;
  const before = useRef(history);
  if (!game?.ended) before.current = history;
  const past = before.current;
  const pace = useMemo(() => (played && mode !== "arena" ? usualPace(past, played, mode, lane) : undefined), [past, played, mode, lane]);
  const built = useMemo(
    () => (data ? buildBoard({ data, settings, mode, champSelect, game, power, profiles, tierList, matchups, pairs, goal, timeline, position, builds, book, advice, buffs, pace }) : null),
    [data, settings, mode, champSelect, game, power, profiles, tierList, matchups, pairs, goal, timeline, position, builds, book, advice, buffs, pace],
  );
  const view = built?.view;
  const wanted = (built?.needs ?? []).map((n) => `${n.champion}|${n.position}`).join();

  useEffect(() => {
    if (view) sendBoard(view);
  }, [view]);
  useEffect(() => {
    for (const need of built?.needs ?? []) void actions.loadMatchups(need.champion, need.position);
  }, [wanted, champSelect]); // eslint-disable-line react-hooks/exhaustive-deps
  const duos = (built?.pairs ?? []).join();
  useEffect(() => {
    for (const adc of duos ? duos.split(",") : []) void actions.loadPairs(adc);
  }, [duos]);
  useEffect(() => {
    if (view && view.stage !== "idle") void actions.loadTierList(mode);
  }, [view?.stage, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void bridge.on(BOARD_VIEW_REQUEST, () => latest && sendBoard(latest, true)).then((u) => (alive ? (off = u) : u()));
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  return null;
}
