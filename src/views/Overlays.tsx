import { useId, useMemo, useState, type ReactNode } from "react";
import { t, tf } from "../i18n";
import { actions, getState, lastGame, useApp, type Derived } from "../app/store";
import { isTauri, setHudEdit } from "../bridge";
import { PageHeader } from "../ui/PageHeader";
import { toast } from "../ui/Toasts";
import { Kbd, Segmented, Toggle } from "../ui/controls";
import { Icon } from "../ui/icons";
import { keyLabel } from "../ui/keyLabel";
import { hudHasContent } from "./MiniHud";
import { OverlayStage } from "./OverlayStage";
import { OverlayPreview } from "./overlayPreviews";
import { sampleHudModel, useHudModel } from "./hudModel";
import { hudOf } from "./hudSettings";
import {
  AbilityBarRows,
  BadgeRows,
  ChampSelectRow,
  DeathShopRow,
  DiscordIdRow,
  FadeRow,
  FullViewRow,
  MatchWindowRows,
  PanelBehavior,
  PanelContents,
  PanelCornerRow,
  PanelOpacityRow,
  PanelSizeRow,
  PanelToggleRow,
  PickReminderRow,
  openSettings,
  update,
  useHudOpacity,
} from "./overlaySettings";
import { CampTimersRow } from "../ui/CampTimers";
import { CoachLearnsRow, VoiceRows } from "./voiceSettings";
import { OVERLAYS, overlayOn, overlayPatch, overlayWarning, type OverlayDef, type OverlayId } from "./overlaysModel";
import { ActionRow } from "./settingsUi";
import "./overlays.css";

type SetupTab = "basics" | "contents" | "behavior";

function moveInGame() {
  void setHudEdit(true, true);
  if (!isTauri) toast(t("Moving the overlay needs the desktop app"), "info");
}

function PanelSetup() {
  const s = useApp((st) => st.settings);
  const data = useApp((st) => st.data);
  const inGame = useApp((st) => !!st.live);
  const [tab, setTab] = useState<SetupTab>("basics");
  const [held, setHeld] = useState(false);
  const [opacity, setOpacity] = useHudOpacity();
  const hud = hudOf(s);
  const live = useHudModel();
  const useLive = inGame && hudHasContent({ ...hud, collapsed: false }, live);
  const model = useLive ? live : sampleHudModel(data, hud.bench);
  const big = held && s.hudBig && !!model.picks;
  const key = keyLabel(s.hotkeyBig);
  return (
    <section className="ov-panel" aria-label={t("Item panel")}>
      <div className="ov-look">
        <div className="ov-stage-wrap">
          <OverlayStage hud={{ ...hud, opacity }} model={model} big={big} off={!s.hudEnabled} />
          {!s.hudEnabled && (
            <div className="ov-off">
              <p>{t("The overlay is off. Nothing shows in your game.")}</p>
              <button type="button" className="btn" onClick={() => update({ hudEnabled: true })}>
                {t("Turn it on")}
              </button>
            </div>
          )}
        </div>
        <div className="ov-look-foot">
          <Segmented
            label={t("Preview")}
            value={big ? "held" : "always"}
            onChange={(v) => {
              setHeld(v === "held");
              if (v === "held" && !s.hudBig) update({ hudBig: true });
            }}
            options={[
              { value: "always", label: "All game" },
              { value: "held", label: key ? tf("Holding {key}", { key }) : t("Full view") },
            ]}
          />
          <span className="ov-look-note">{t(useLive ? (held && !model.picks ? "The full view is for Summoner's Rift" : "Your game now") : "Sample game")}</span>
        </div>
      </div>
      <div className="ov-setup">
        <Segmented<SetupTab>
          label={t("Item panel")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "basics", label: "Basics" },
            { value: "contents", label: "Contents" },
            { value: "behavior", label: "Behavior" },
          ]}
        />
        <div className="sg-box">
          {tab === "basics" && (
            <>
              <PanelToggleRow />
              <PanelSizeRow />
              <PanelCornerRow />
              <PanelOpacityRow value={opacity} onChange={setOpacity} />
              <FullViewRow />
              <div className="ov-move-row">
                <button type="button" className="btn btn-primary" onClick={moveInGame}>
                  {t("Move it in game")}
                </button>
                {s.hotkeyHudEdit && (
                  <span className="sg-hint">
                    {t("or press")} <Kbd>{s.hotkeyHudEdit}</Kbd>
                  </span>
                )}
              </div>
            </>
          )}
          {tab === "contents" && <PanelContents />}
          {tab === "behavior" && <PanelBehavior />}
        </div>
      </div>
    </section>
  );
}

function LastGameRow() {
  const has = useApp((s) => !!lastGame(s.history));
  return <ActionRow title="Your last game" hint={has ? "Open its summary now" : "Shows here after your first game"} label="Open" disabled={!has} onClick={actions.openLastGame} />;
}

const OPTIONS: Partial<Record<OverlayId, { preview?: boolean; rows?: () => ReactNode }>> = {
  timers: { preview: true, rows: () => <CampTimersRow /> },
  coach: { preview: true, rows: () => <CoachLearnsRow /> },
  voice: { rows: () => <VoiceRows /> },
  scoreboard: { preview: true },
  loadingtags: { preview: true },
  levelup: { preview: true, rows: () => <AbilityBarRows /> },
  shop: {
    rows: () => (
      <>
        <FadeRow />
        <DeathShopRow />
      </>
    ),
  },
  augments: {
    preview: true,
    rows: () => (
      <>
        <BadgeRows />
        <ActionRow title="Reading the cards" hint="The part of the screen it reads, and a test" label="Open Settings" onClick={() => openSettings("detection")} />
      </>
    ),
  },
  picks: { preview: true, rows: () => <PickReminderRow /> },
  champselect: { preview: true, rows: () => <ChampSelectRow /> },
  matchwindow: { rows: () => <MatchWindowRows /> },
  postgame: { rows: () => <LastGameRow /> },
  discord: { preview: true, rows: () => <DiscordIdRow /> },
};

function OverlayRow({ def, d, open, onOpen }: { def: OverlayDef; d: Derived; open: boolean; onOpen: () => void }) {
  const s = useApp((st) => st.settings);
  const id = useId();
  const on = overlayOn(def.id, s);
  const warning = overlayWarning(def.id, s);
  const options = OPTIONS[def.id];
  const Rows = options?.rows;
  return (
    <li className={`ov-item ${open ? "is-open" : ""}`} data-overlay={def.id}>
      <div className="row">
        <Icon name={def.icon} size={18} className="ov-item-icon" />
        <span className="row-main">
          <span className="ov-item-name">
            {t(def.title)}
            {def.only && <span className="badge">{t(def.only)}</span>}
          </span>
          <span className="row-note">{t(def.desc)}</span>
          {warning && (
            <span className="ov-warn" role="status">
              {t(warning.text)}
              {warning.fix && (
                <button type="button" onClick={() => update(warning.fix!.patch)}>
                  {t(warning.fix.label)}
                </button>
              )}
            </span>
          )}
        </span>
        {options && (
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${t(Rows ? "Options" : "Preview")}: ${t(def.title)}`} onClick={onOpen}>
            {t(Rows ? "Options" : "Preview")}
            <Icon name="chevronDown" size={14} />
          </button>
        )}
        <Toggle checked={on} onChange={(v) => update(overlayPatch(def.id, v, getState().settings))} ariaLabel={t(def.title)} />
      </div>
      {open && options && (
        <div className={`ov-options ${options.preview && Rows ? "is-split" : ""}`} id={id}>
          {options.preview && <OverlayPreview id={def.id} d={d} />}
          {Rows && (
            <div className="ov-rows">
              <Rows />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

const MORE = OVERLAYS.filter((o) => o.id !== "hud");

export function OverlaysView({ d }: { d: Derived }) {
  const [open, setOpen] = useState<OverlayId | null>(null);
  const key = useApp((s) => (s.settings.hudBig ? s.settings.hotkeyBig : ""));
  const sub = useMemo(() => [t("Your next items stay on screen while you play."), key && tf("Hold {key} for the full view.", { key: keyLabel(key) })].filter(Boolean).join(" "), [key]);
  return (
    <div className="view">
      <PageHeader title="Overlay" sub={sub} />
      <PanelSetup />
      <section className="section" aria-labelledby="ov-more">
        <header className="section-head">
          <h2 className="section-title" id="ov-more">
            {t("More overlays")}
          </h2>
        </header>
        <ul className="panel card-flush rows">
          {MORE.map((o) => (
            <OverlayRow key={o.id} def={o} d={d} open={open === o.id} onOpen={() => setOpen(open === o.id ? null : o.id)} />
          ))}
        </ul>
        <p className="ov-safe">{t("Runespike reads your screen and Riot's own game data. It never reads game memory and never clicks or types for you.")}</p>
      </section>
    </div>
  );
}
