import { useSyncExternalStore } from "react";
import * as bridge from "../bridge";
import { BOARD_VIEW_EVENT, BOARD_VIEW_REQUEST, type BoardView } from "../views/boardView";

let view: BoardView | null = null;
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useBoard = (): BoardView | null => useSyncExternalStore(subscribe, () => view);

function show(next: BoardView) {
  view = next;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(next.vars)) root.style.setProperty(k, v);
  root.dataset.theme = next.theme;
  listeners.forEach((l) => l());
}

let started = false;
export async function initBoard() {
  if (started) return;
  started = true;
  await bridge.on<BoardView>(BOARD_VIEW_EVENT, show);
  const ask = () => void bridge.broadcast(BOARD_VIEW_REQUEST, null);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ask());
  ask();
}
