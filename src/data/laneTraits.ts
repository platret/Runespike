export interface LaneTraits {
  safe: number;
  shred: number;
  burst: number;
}

const t = (safe: number, shred: number, burst: number): LaneTraits => ({ safe, shred, burst });

export const LANE_TRAITS: Record<string, LaneTraits> = {
  Aphelios: t(0, 2, 3),
  Ashe: t(1, 2, 0),
  Brand: t(0, 3, 2),
  Caitlyn: t(2, 1, 2),
  Cassiopeia: t(1, 3, 1),
  Corki: t(2, 1, 2),
  Draven: t(1, 1, 3),
  Ezreal: t(3, 1, 2),
  Jhin: t(0, 0, 3),
  Jinx: t(0, 2, 2),
  Kaisa: t(2, 2, 2),
  Kalista: t(3, 2, 1),
  KogMaw: t(0, 3, 1),
  Lucian: t(2, 1, 3),
  MissFortune: t(0, 1, 3),
  Nilah: t(1, 1, 2),
  Samira: t(1, 1, 3),
  Senna: t(1, 2, 1),
  Sivir: t(2, 1, 1),
  Smolder: t(1, 3, 1),
  Tristana: t(3, 1, 3),
  Twitch: t(1, 2, 2),
  Varus: t(0, 3, 2),
  Vayne: t(2, 3, 1),
  Xayah: t(3, 1, 2),
  Zeri: t(2, 1, 1),
  Ziggs: t(1, 1, 2),
};
