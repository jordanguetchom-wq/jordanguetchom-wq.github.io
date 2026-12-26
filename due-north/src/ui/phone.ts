// The Android app shows these same screens. This is how they talk to the phone around them.
// In a browser there's no phone to talk to, and `phone` is null.
// The other half is in android/app/src/main/java: Phone.kt.

import { nowIs } from "../days.js";
import { remindersFor } from "../reminders.js";
import type { State } from "../state.js";

/** Only plain text can go across, so lists are sent as JSON. */
interface Phone {
  /** What was saved last. Empty the first time. */
  load(): string;
  /** False if the last one didn't fit on the phone. */
  save(state: string): boolean;
  /** Every reminder to come. They replace the ones it had. */
  remind(list: string): void;
  /** Shows a reminder right away, to see what they look like. */
  remindNow(reminder: string): void;
  /** Does the phone let it show reminders? "ask" means it hasn't been asked yet. */
  reminders(): "on" | "off" | "ask";
  /** Asks. If the answer was no before, this opens the phone's own settings. */
  allowReminders(): void;
  /** Lets the person pick where a file goes. The answer comes back as news. */
  saveFile(name: string, type: string, text: string): void;
  /** Colours for the strip behind the clock and the one at the bottom, like "rgb(0, 0, 0)". */
  colours(top: string, bottom: string): void;
  /** A small buzz under the finger. */
  tap(): void;
  /** What happened outside the screens since this was last called. */
  news(): string;
}

export interface News {
  /** Tasks marked as done on a reminder. */
  done: string[];
  /** Where the reminder they pressed leads. */
  open: string | null;
  /** Files opened with the app, or shared to it. */
  files: { name: string; url: string }[];
  /** Text shared to it. */
  text: string | null;
  /** They just answered the phone's question about reminders. */
  answered: boolean;
  /** Only there once a file has been dealt with: true if it saved, null if they changed their mind. */
  saved?: boolean | null;
}

declare global {
  interface Window {
    dueNorthPhone?: Phone;
    /** The phone calls this when there's news. */
    dueNorthNews?: () => void;
    /** The phone calls this when Back is pressed. False means there's nowhere to go back to, so the app closes. */
    dueNorthBack?: () => boolean;
  }
}
export const phone: Phone | null = window.dueNorthPhone ?? null;

let waiting: (() => void) | null = null, timer = 0;
/** Works the reminders out again, a moment after the last change. */
export function setReminders(state: State): void {
  if (!phone) return;
  clearTimeout(timer);
  waiting = () => { clearTimeout(timer); waiting = null; phone.remind(JSON.stringify(remindersFor(state, nowIs()))); };
  timer = window.setTimeout(waiting, 500);
}
// Leaving the app is the last chance to do it.
document.addEventListener("visibilitychange", () => { if (document.hidden) waiting?.(); });

/** Back closes the window that's open, or goes up a level, or goes Home. */
export function goBack(): boolean {
  const open = [...document.querySelectorAll("dialog")].at(-1); // they're only on the page while they're needed
  if (open) { open.dispatchEvent(new Event("cancel", { cancelable: true })); return true; }
  const [screen, id] = location.hash.slice(1).split("/");
  if (!screen || (screen === "home" && !id)) return false;
  location.hash = screen === "setup" && id === "reminders" ? "setup/dates" : id ? screen : "home";
  return true;
}

/** Whatever touches the top of the screen: the yellow bar over the sample, the sky, or just the page. */
const atTop = (): Element => [...document.querySelectorAll(".sample, .scene")].find((e) => { const r = e.getBoundingClientRect(); return r.top <= 0 && r.bottom > 0; }) ?? document.body;
/** And the bottom: the open window, the menu, or just the page. On a wide screen the first two are somewhere else. */
const atBottom = (): Element => ["dialog[open]", "nav"].map((s) => document.querySelector<HTMLElement>(s)).find((e) => e && e.offsetWidth >= innerWidth - 1 && e.getBoundingClientRect().bottom >= innerHeight - 1) ?? document.body;
/** A background as red, green, blue and how solid it is. Mixed colours are given as parts of 1, like "color(srgb 0.5 1 0.2)". */
const paint = (e: Element, part?: string): number[] => {
  const css = getComputedStyle(e, part).backgroundColor, full = css.startsWith("color(") ? 255 : 1;
  const [red = 0, green = 0, blue = 0, solid = 1] = (css.match(/[\d.]+(e-?\d+)?/g) ?? []).map(Number);
  return [red * full, green * full, blue * full, solid];
};
let shown: Element | null = null;
/** The strips behind the phone's clock and at the bottom take the colour of whatever is next to them. */
export function tint(): void {
  const dialog = document.querySelector("dialog[open]"), shade = dialog ? paint(dialog, "::backdrop") : [0, 0, 0, 0]; // what dims the page behind an open window
  const colour = (e: Element) => { const own = paint(e), dim = e === dialog ? 0 : shade[3]; return `rgb(${[0, 1, 2].map((i) => Math.round(own[i] * (1 - dim) + shade[i] * dim)).join(", ")})`; };
  shown = atTop();
  const top = colour(shown);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", top);
  phone?.colours(top, colour(atBottom()));
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", tint);
addEventListener("scroll", () => { if (atTop() !== shown) tint(); }, { passive: true });
