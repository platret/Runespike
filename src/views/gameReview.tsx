import { useMemo } from "react";
import { myOpggLink, rolePosition, useApp, webKey } from "../app/store";
import * as bridge from "../bridge";
import { findAugment, rankAugments, type AugmentScore } from "../engine/augments";
import { recommendBuild } from "../engine/build";
import { DATA_SOURCE_LABEL, defaultWebSource } from "../engine/dataSource";
import { datasetMode, matchMode } from "../engine/mode";
import { baselineFor, roleOf } from "../engine/riftBaseline";
import { opggPosition } from "../engine/sources/opgg";
import { getItemMap, itemMapFor, setItemMap } from "../engine/staticData";
import { analyzeEnemies } from "../engine/threat";
import type { ChampionStats, Item, MatchRecord, PlayerState, StaticData } from "../engine/types";
import { applyVariant, pickVariant, variantsFor } from "../engine/variants";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { ActionMenu } from "../ui/ActionMenu";
import { AugmentTip } from "../ui/GameTips";
import { ItemIcon } from "../ui/ItemIcon";
import { toast } from "../ui/Toasts";
import { RARITY_LABEL, winRate } from "../ui/format";
import { copyOpggLink } from "../ui/opggLink";
import { wrappedPng } from "../ui/wrappedImage";
import { BuiltItems, coreTiming } from "./GameTimeline";
import "./gameReview.css";

const JUST_ENDED_MS = 60 * 60_000;

interface BuildCheck {
  core: Item[];
  extra: Item[];
  source: string;
}

async function shareRecap(record: MatchRecord, history: MatchRecord[], data: StaticData | null | undefined, how: "save" | "copy") {
  try {
    const png = await wrappedPng(record, history, data);
    if (how === "copy") {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      toast(tx("Image copied"), "good", { id: "recap", detail: tx("Paste it into Discord (Ctrl+V).") });
      return;
    }
    const name = `runespike-${record.champion.toLowerCase()}-${record.date.slice(0, 10)}-${record.date.slice(11, 16).replace(":", "")}.png`;
    const saved = await bridge.saveExport(name, png).catch(() => undefined);
    if (saved) {
      toast(tx("Image saved"), "good", { id: "recap", detail: saved });
      void bridge.revealExport(saved).catch(() => {});
      return;
    }
    const url = URL.createObjectURL(png);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(tx("Image saved"), "good", { id: "recap", detail: tx("It's in your Downloads folder.") });
  } catch {
    toast(tx("Couldn't create the image"), "bad", { id: "recap", detail: how === "copy" ? tx("The clipboard is unavailable here; try Save image.") : tx("Try Copy image instead.") });
  }
}

export function ShareMenu({ record, up }: { record: MatchRecord; up?: boolean }) {
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const opgg = useApp((s) => myOpggLink(s.settings));
  return (
    <ActionMenu
      up={up}
      label={tx("Share")}
      groups={[
        {
          actions: [
            { label: tx("Save image"), hint: tx("A picture of this game (PNG)"), run: () => void shareRecap(record, history, data, "save") },
            { label: tx("Copy image"), hint: tx("Paste it into Discord (Ctrl+V)."), run: () => void shareRecap(record, history, data, "copy") },
            ...(opgg ? [{ label: tx("Copy OP.GG link"), hint: tx("Your OP.GG profile, where this game is listed"), run: () => void copyOpggLink(opgg) }] : []),
          ],
        },
      ]}
    />
  );
}

export function useReview(record: MatchRecord) {
  const data = useApp((s) => s.data);
  const settings = useApp((s) => s.settings);
  const dataset = useApp((s) => s.stats);
  const web = useApp((s) => s.web);
  const lastRole = useApp(rolePosition);
  const mode = matchMode(record);
  const base = data?.championsById.get(record.champion);
  const position = opggPosition(record.role) ?? (Date.now() - Date.parse(record.date) < JUST_ENDED_MS ? lastRole : undefined);

  const variant = useMemo(() => (base ? pickVariant(base, settings.buildStyles[base.id]) : undefined), [base, settings.buildStyles]);
  const champion = useMemo(() => (base ? applyVariant(base, variant) : undefined), [base, variant]);
  const threat = useMemo(
    () =>
      analyzeEnemies(
        record.enemies.map((id): PlayerState => {
          const c = data?.championsById.get(id);
          return { championName: c?.name ?? id, champion: c, riotId: "", team: "CHAOS", level: 18, items: [], kills: 0, deaths: 0, assists: 0, isMe: false };
        }),
      ),
    [record.enemies, data],
  );
  const stats: ChampionStats | undefined = useMemo(() => {
    if (!base || !mode) return undefined;
    const own = dataset && datasetMode(dataset) === mode ? dataset.champions[base.id] : undefined;
    if (own && own.games > 0) return own;
    if (!settings.webStats) return undefined;
    const site = web.champions[webKey(mode, base.id, position)];
    return site && typeof site === "object" && site.games > 0 ? site : undefined;
  }, [base, dataset, settings.webStats, web, mode, position]);

  const build = useMemo((): BuildCheck | undefined => {
    if (!data || !champion || !base || !mode) return undefined;
    if (mode === "sr") {
      const usual = baselineFor(data, champion, roleOf(position, champion), record.items, stats);
      if (usual.source === "template") return undefined;
      return { core: usual.core, extra: [], source: usual.source === "opgg" ? DATA_SOURCE_LABEL[defaultWebSource(mode)] : tx("the build that ships with the app") };
    }
    const before = getItemMap();
    setItemMap(itemMapFor(mode));
    try {
      const variantIsDefault = !variant || variantsFor(base)[0]?.id === variant.id;
      const plan = recommendBuild({ data, champion, threat, playstyle: settings.playstyle, stats: variantIsDefault ? stats : undefined, startGold: settings.startGold, variant, variantIsDefault, mode, augments: record.augments });
      const core = plan.order.filter((r) => r.kind === "core").map((r) => r.item);
      return { core, extra: plan.situational.filter((r) => r.kind === "situational" && !core.includes(r.item)).map((r) => r.item), source: plan.sourceLabel };
    } catch {
      return undefined;
    } finally {
      setItemMap(before);
    }
  }, [data, base, champion, threat, settings.playstyle, settings.startGold, stats, variant, mode, position, record]);

  const augments = useMemo((): Array<{ name: string; score?: AugmentScore }> => {
    if (!champion) return [];
    const ranked = rankAugments(
      record.augments.flatMap((name) => findAugment(name) ?? []),
      { champion, threat, stats, global: settings.webStats && mode !== "arena" ? (web.global ?? undefined) : undefined, globalAvgWr: web.globalAvgWr, mode },
    );
    return record.augments.map((name) => ({ name, score: ranked.find((r) => r.augment.name === name) }));
  }, [record.augments, champion, threat, stats, web.global, web.globalAvgWr, settings.webStats, mode]);

  return { build, augments };
}

export function BuildSection({ record, data, build }: { record: MatchRecord; data: StaticData | null | undefined; build?: BuildCheck }) {
  const owned = new Set(record.items.map((id) => data?.items.get(id)?.name));
  const core = build?.core ?? [];
  const missing = core.filter((it) => !owned.has(it.name));
  const answers = (build?.extra ?? []).filter((it) => owned.has(it.name));
  const timing = coreTiming(record, data);
  return (
    <section className="section" aria-labelledby="pg-build">
      <header className="section-head">
        <h2 className="section-title" id="pg-build">
          {tx("Your build")}
        </h2>
        {timing && <span className="dim tnum">{timing}</span>}
      </header>
      <BuiltItems record={record} data={data} core={new Set(core.map((it) => it.name))} />
      {core.length > 0 && (
        <p className="pg-core">
          <span title={tf("Core build from {source}, for the patch you have now.", { source: build!.source })}>{tf("You built {built} of {total} core items.", { built: core.length - missing.length, total: core.length })}</span>
          {missing.length > 0 && (
            <>
              {" "}
              {tx("Not built:")}
              {missing.map((it) => (
                <span key={it.id} className="pg-missing">
                  <ItemIcon item={it} size={24} note={tx("Not in your final build")} />
                  {it.name}
                </span>
              ))}
            </>
          )}
        </p>
      )}
      {answers.length > 0 && <p className="pg-core">{tf("Good call on {items} against this comp.", { items: answers.map((it) => it.name).join(", ") })}</p>}
    </section>
  );
}

export function AugmentSection({ augments, champion }: { augments: Array<{ name: string; score?: AugmentScore }>; champion: string }) {
  return (
    <section className="section" aria-labelledby="pg-augs">
      <header className="section-head">
        <h2 className="section-title" id="pg-augs">
          {tx("Augments")}
        </h2>
        <span className="dim">{tf("Graded for {champion}", { champion })}</span>
      </header>
      <ul className="rows pg-augs">
        {augments.map(({ name, score }) => {
          const rarity = findAugment(name)?.rarity;
          return (
            <li key={name} className="row">
              <span className="badge pg-grade">{score?.grade ?? "?"}</span>
              <span className="row-main">
                <AugmentTip name={name}>
                  <span className="row-name" tabIndex={0}>
                    {name}
                  </span>
                </AugmentTip>
                <span className="row-note">{te(score?.reasons[0]) ?? (rarity ? tx(RARITY_LABEL[rarity]) : tx("Unknown augment"))}</span>
              </span>
              {score?.winRate && (
                <span className="pf-num">
                  {winRate(score.winRate.rate)}
                  <span className="row-note">{tx("Win rate")}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
