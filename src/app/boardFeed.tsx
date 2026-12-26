import { useEffect, useMemo } from "react";
import * as bridge from "../bridge";
import { BOARD_VIEW_EVENT, BOARD_VIEW_REQUEST, type BoardView } from "../views/boardView";
import { boardBuilds } from "./boardBuilds";
import { buildBoard, matchChampions } from "./boardModel";
import { actions, rolePosition, useApp, useDerived, useSpellBook } from "./store";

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
  const timeline = useApp((s) => s.timeline);
  const position = useApp(rolePosition);
  const mode = derived.gameMode;
  const tierList = useApp((s) => s.tierLists[mode]);
  const game = playing ? derived.game : null;
  const { power, picks: advice } = derived;
  const book = useSpellBook(matchChampions(champSelect, game).map((c) => c.id));
  const { champion, championStats, plan, choice, skillPlan, builds: options, buildIndex, laner, matchup } = derived;
  const builds = useMemo(
    () => (data ? boardBuilds({ gameMode: mode, champion, championStats, plan, choice, skillPlan, builds: options, buildIndex, laner, matchup }, data, settings) : undefined),
    [data, settings, mode, champion, championStats, plan, choice, skillPlan, options, buildIndex, laner, matchup],
  );
  const built = useMemo(
    () => (data ? buildBoard({ data, settings, mode, champSelect, game, power, profiles, tierList, matchups, timeline, position, builds, book, advice }) : null),
    [data, settings, mode, champSelect, game, power, profiles, tierList, matchups, timeline, position, builds, book, advice],
  );
  const view = built?.view;
  const wanted = built?.needs ? `${built.needs.position}|${built.needs.champions.join()}` : "";

  useEffect(() => {
    if (view) sendBoard(view);
  }, [view]);
  useEffect(() => {
    const needs = built?.needs;
    if (needs) for (const id of needs.champions) void actions.loadMatchups(id, needs.position);
  }, [wanted, champSelect]); // eslint-disable-line react-hooks/exhaustive-deps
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
