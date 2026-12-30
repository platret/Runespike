import { useMemo, useRef } from "react";
import { NO_BUFFS, heldBuffs, watchBuffs, type HeldBuff } from "../engine/buffHolders";
import { objectives } from "../engine/objectives";
import type { GameSnapshot } from "../engine/types";

export function useBuffs(game: GameSnapshot | null): HeldBuff[] {
  const watch = useRef(NO_BUFFS);
  return useMemo(() => {
    const buffs = (game && objectives(game)?.buffs) ?? [];
    if (!game || !buffs.length) return [];
    watch.current = watchBuffs(watch.current, game, buffs);
    return heldBuffs(watch.current, game, buffs);
  }, [game]);
}
