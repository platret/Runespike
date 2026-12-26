import { playClip } from "../bridge";
import type { Callout } from "../engine/callouts";
import type { Lang } from "../i18n";

export const clipOf = (c: Callout): string => (c.k === "objective" ? `${c.id}-${c.seconds}` : c.k);

export const sayCallout = (c: Callout, volume: number, lang: Lang): Promise<boolean> => playClip(`${lang}/${clipOf(c)}`, volume);
