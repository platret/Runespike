import { useEffect, useRef, useState } from "react";
import shapes from "../demo/voice.json";

type Lang = "en" | "es" | "pt";
type Clip = "dragon-60" | "lane-dead" | "lane-back" | "buy";

const LANGS: Array<[Lang, string]> = [
  ["en", "English"],
  ["es", "Español"],
  ["pt", "Português"],
];
const CLIPS: Array<[Clip, string]> = [
  ["dragon-60", "Dragon timer"],
  ["lane-dead", "Lane opponent dead"],
  ["lane-back", "On the way back"],
  ["buy", "Enough gold"],
];
/** What the recordings say, from scripts/voice-clips.py in the app. */
const SAYS: Record<Lang, Record<Clip, string>> = {
  en: {
    "dragon-60": "Dragon spawns in one minute.",
    "lane-dead": "Your lane opponent is dead. You have time to push.",
    "lane-back": "Careful, your lane opponent is coming back.",
    buy: "You have the gold for your next item.",
  },
  es: {
    "dragon-60": "El dragón aparece en un minuto.",
    "lane-dead": "Tu rival de línea ha muerto. Tienes tiempo para empujar.",
    "lane-back": "Cuidado, tu rival de línea está volviendo.",
    buy: "Tienes oro para tu próximo objeto.",
  },
  pt: {
    "dragon-60": "O dragão aparece em um minuto.",
    "lane-dead": "Seu rival de rota morreu. Você tem tempo para empurrar.",
    "lane-back": "Cuidado, seu rival de rota está voltando.",
    buy: "Você tem ouro para o seu próximo item.",
  },
};

export function Voice() {
  const [lang, setLang] = useState<Lang>("en");
  const [clip, setClip] = useState<Clip>("dragon-60");
  const [at, setAt] = useState<number | null>(null); // 0..1 while it plays
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  const play = (l: Lang, c: Clip) => {
    setLang(l);
    setClip(c);
    audio.current?.pause();
    const sound = new Audio(`/voice/${l}/${c}.mp3`);
    audio.current = sound;
    const { seconds } = shapes[`${l}/${c}`];
    setAt(0);
    const tick = () => {
      if (audio.current !== sound) return;
      if (sound.ended || sound.error || sound.paused) return setAt(null);
      setAt(Math.min(1, sound.currentTime / seconds));
      requestAnimationFrame(tick);
    };
    sound.play().then(tick, () => audio.current === sound && setAt(null));
  };
  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setAt(null);
  };

  const text = SAYS[lang][clip];
  const words = text.split(" ");
  let letters = 0;
  const { bars } = shapes[`${lang}/${clip}`];
  const playing = at !== null;

  return (
    <section className="voice" id="voice">
      <div className="wrap">
        <div className="voice-head">
          <h2>It can say it, too.</h2>
          <p>A calm voice for the moments you miss while you’re farming. Off until you turn it on.</p>
          <div className="langs" role="group" aria-label="Language">
            {LANGS.map(([id, name]) => (
              <button key={id} type="button" lang={id} aria-pressed={id === lang} onClick={() => (playing ? play(id, clip) : setLang(id))}>
                {name}
              </button>
            ))}
          </div>
        </div>

        <p className="says" lang={lang} data-playing={playing || undefined}>
          <span className="line">
            {words.map((w, i) => {
              const from = letters / text.length;
              letters += w.length + 1;
              return (
                <span key={`${w}${i}`} data-said={playing && at >= from ? "" : undefined}>
                  {w}{" "}
                </span>
              );
            })}
          </span>
        </p>

        <div className="sound">
          <button type="button" className="sound-play" onClick={() => (playing ? stop() : play(lang, clip))} aria-label={playing ? "Stop" : `Play: ${text}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4l13 8-13 8z" />}
            </svg>
          </button>
          <span className="bars" aria-hidden="true">
            {bars.map((h, i) => (
              <i key={i} data-said={playing && at >= i / bars.length ? "" : undefined} style={{ "--h": Math.max(0.05, h / 100) } as React.CSSProperties} />
            ))}
          </span>
        </div>

        <div className="clips" role="group" aria-label="Callouts">
          {CLIPS.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={id === clip} onClick={() => play(lang, id)}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
