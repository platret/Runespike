import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

OUT = Path(__file__).parent.parent / "public" / "voice"
RATE = 24000

VOICES = {"en": ("af_heart", "en-us"), "es": ("ef_dora", "es"), "pt": ("pf_dora", "pt-br")}

TIMES = {
    "en": {60: "in one minute", 50: "in fifty seconds", 40: "in forty seconds"},
    "es": {60: "en un minuto", 50: "en cincuenta segundos", 40: "en cuarenta segundos"},
    "pt": {60: "em um minuto", 50: "em cinquenta segundos", 40: "em quarenta segundos"},
}

OBJECTIVES = {
    "en": {"dragon": "Dragon spawns", "elder": "Elder Dragon spawns", "grubs": "Void grubs spawn", "herald": "Rift Herald spawns", "baron": "Baron spawns"},
    "es": {"dragon": "El dragón aparece", "elder": "El dragón ancestral aparece", "grubs": "Las larvas del vacío aparecen", "herald": "El heraldo de la grieta aparece", "baron": "El barón aparece"},
    "pt": {"dragon": "O dragão aparece", "elder": "O dragão ancião aparece", "grubs": "As vastilarvas aparecem", "herald": "O arauto do vale aparece", "baron": "O barão aparece"},
}

LINES = {
    "en": {
        "lane-dead": "Your lane opponent is dead. You have time to push.",
        "lane-back": "Careful, your lane opponent is coming back.",
        "buy": "You have the gold for your next item.",
    },
    "es": {
        "lane-dead": "Tu rival de línea ha muerto. Tienes tiempo para empujar.",
        "lane-back": "Cuidado, tu rival de línea está volviendo.",
        "buy": "Tienes oro para tu próximo objeto.",
    },
    "pt": {
        "lane-dead": "Seu rival de rota morreu. Você tem tempo para empurrar.",
        "lane-back": "Cuidado, seu rival de rota está voltando.",
        "buy": "Você tem ouro para o seu próximo item.",
    },
}


def texts(lang):
    timed = {f"{o}-{s}": f"{what} {when}." for o, what in OBJECTIVES[lang].items() for s, when in TIMES[lang].items()}
    return {**timed, **LINES[lang]}


def clean(sound):
    loud = np.flatnonzero(np.abs(sound) > 0.01)
    sound = sound[max(0, loud[0] - RATE // 50) : loud[-1] + RATE // 10].copy()
    sound *= 0.12 / np.sqrt(np.mean(sound**2))
    sound *= min(1, 0.89 / np.abs(sound).max())
    fade = np.linspace(0, 1, RATE // 100)
    sound[: fade.size] *= fade
    sound[-fade.size :] *= fade[::-1]
    return sound


def main(model, voices):
    kokoro = Kokoro(model, voices)
    for lang, (voice, accent) in VOICES.items():
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        for name, text in texts(lang).items():
            sound, rate = kokoro.create(text, voice=voice, speed=1.05, lang=accent)
            assert rate == RATE
            sf.write(OUT / lang / f"{name}.mp3", clean(sound), RATE, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.8)


if __name__ == "__main__":
    main(*sys.argv[1:3])
