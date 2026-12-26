import { useSyncExternalStore } from "react";
import * as bridge from "../bridge";
import { BOARD_PAGE_EVENT, BOARD_VIEW_EVENT, BOARD_VIEW_REQUEST, type BoardPage, type BoardView } from "../views/boardView";

let view: BoardView | null = null;
let page: BoardPage | null = null;
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const changed = () => listeners.forEach((l) => l());

const inMatch = () => view?.stage === "loading" || view?.stage === "game";
const currentPage = (): BoardPage => page ?? (view?.stage === "loading" ? "players" : "match");

export const useBoard = (): BoardView | null => useSyncExternalStore(subscribe, () => view);
export const useBoardPage = (): BoardPage => useSyncExternalStore(subscribe, currentPage);

export function showPage(next: BoardPage) {
  page = next;
  changed();
}

function onPage({ page: wanted, pressed }: { page: BoardPage; pressed?: boolean }) {
  if (pressed && (!inMatch() || wanted === currentPage())) void bridge.setMatchWindow(false);
  else showPage(wanted);
}

function show(next: BoardView) {
  view = next;
  if (!inMatch()) page = null;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(next.vars)) root.style.setProperty(k, v);
  root.dataset.theme = next.theme;
  changed();
}

let started = false;
export async function initBoard() {
  if (started) return;
  started = true;
  await bridge.on<BoardView>(BOARD_VIEW_EVENT, show);
  await bridge.on<{ page: BoardPage; pressed?: boolean }>(BOARD_PAGE_EVENT, onPage);
  page = (await bridge.boardPage()) as BoardPage | null;
  const ask = () => void bridge.broadcast(BOARD_VIEW_REQUEST, null);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ask());
  ask();
}
