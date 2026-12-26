// Turns the words around a piece of work into a short title for the list.

import { findTimes } from "./findDates.js";
import { tidyTitle } from "./quickAdd.js";
import type { Thing } from "./things.js";

/** "To be announced", in its many forms. */
export const LATER = /\bTB[DA]\b|\b(?:to|will)\s+be\s+(?:announced|determined|arranged|scheduled|decided)\b|\bset\s+by\s+the\s+(?:registrar|university|college)\b|\b(?:finals?|exam(?:ination)?s?)\s+week\b(?!\s+of\b)/i;

export const singular = (s: string) => s.replace(/quizzes/gi, (m) => m.slice(0, 4)).replace(/\banalyses\b/gi, (m) => `${m.slice(0, -2)}is`).replace(/\bstudies\b/gi, (m) => `${m.slice(0, -3)}y`)
  .replace(/\b(exam|(?:mid-?\s?)?term|test|final|homework|assignment|report|project|paper|set|essay|memo|presentation|draft|proposal|poster|reflection|post|review|worksheet|outline|milestone|deliverable|demo|evaluation|assessment|abstract|prototype|portfolio|notebook)s\b/gi, "$1");

/** Cover the dates or times in a text, so they can't be mistaken for part of a name. Its length stays the same. */
export const blank = (text: string, hits: { at: number; end: number }[]) => hits.reduce((t, h) => t.slice(0, h.at) + "\u0001".repeat(h.end - h.at) + t.slice(h.end), text);

/** Leave out "your", "(15%)" and "(20 points)". */
export const plainName = (s: string) => closeBracket(tidyTitle(tidyTitle(s.replace(/\([^)]*(?:%|\bpoints?|\bpts)[^)]*\)?/gi, " ")).replace(/^(?:your|our|an?|the)\s+(?=\S)/i, "")));

/** "Instructions (Rough Draft" lost its end when the text was cut up. */
const closeBracket = (s: string) => (s.lastIndexOf("(") > s.lastIndexOf(")") ? `${s})` : s);

/** What's left of "Due: Profile" or "Peer evals due by 11:59 PM" in a column that already says it's due. */
export const withoutDue = (s: string) => s.replace(/^\W*due\b\s*[:–—-]*\s*/i, "").replace(/\s*[-–—,(:]?\s*\b(?:(?:is|are)\s+)?due\b.*$/i, "").replace(/^(?:submit|turn\s+in|hand\s+in|upload)\s+(?=\S)/i, "");

/** "Exp. #1" and "Ch. 3" only say what the work is about. */
export const JUST_A_LABEL = /^(?:exp(?:eriment|t)?|lab|ch(?:ap(?:ter)?)?|unit|module|sec(?:tion)?)\.?\s*#?\s*\d[\d.]*$/i;
/** So "Exp. #1" in a Reports Due column becomes "Exp. #1 report". */
export function nameLabel(label: string, noun: string | null): string {
  if (!JUST_A_LABEL.test(label)) return label;
  const what = noun ? singular(noun).replace(/^lab(?:oratory)?\s+/i, "") : /^(?:exp|lab)/i.test(label) ? "report" : "homework";
  return `${label} ${/^[A-Z]{2}/.test(what) ? what : what.toLowerCase()}`;
}

/** Where one piece of work ends and the next begins: the last comma, "and" or slash between them. */
export function cutBetween(text: string, from: number, to: number): number {
  let cut = to;
  for (const m of text.slice(from, to).matchAll(/[;,/&+|•(]|\band\b|[.:]\s/gi)) {
    const at = from + m.index!, date = /\u0001+\s*$/.exec(text.slice(from, at));
    cut = m[0][0] === ":" && date ? from + date.index : at + m[0].length; // "Jan 20: HW 1, Feb 3: HW 2" is cut before the date
    if (m[0][0] === ":" && date) return cut;
  }
  // Dates in between belong to whichever side they touch, so never cut through one.
  while (cut < to && text[cut] === "\u0001") cut++;
  return cut;
}

/** In a Due column, some names only make sense whole: "Repair guide (draft)", "Grammar & punctuation exam". */
export function wholeEntry(entry: string, thing: Thing, start: number): string {
  const before = entry.slice(0, thing.at - start), inBrackets = before.lastIndexOf("(") > before.lastIndexOf(")");
  const isShort = entry.trim().split(/\s+/).length < 9 && !/[\u0001\d]/.test(entry);
  return isShort && (inBrackets ? /[a-z]{3}/i.test(before) : /(?:&|\band\b)[^&]*$/i.test(before)) ? plainName(withoutDue(entry)) : "";
}

/** "HW 3: Shear and moment" from "Beams, HW 3: Shear and moment due 1/20". */
export function titleOf(text: string, isColumn: boolean, thing: Thing, start: number, end: number): string {
  const masked = blank(text, findTimes(text));
  const isSentence = !isColumn && !/:\s*$/.test(masked.slice(0, thing.at)) && (masked.split(" ").length > 9 || /^\W*(?:bring|submit|turn|hand|write|complete|finish|prepare|read|start|begin|post|send|e?mail|upload|give|take|present|discuss)\b/i.test(masked) || /\b(?:is|are|will|has|have|must|should|can|may|there|we|i['’]m|we['’]ll)\b/i.test(masked));
  const name = singular(thing.text);
  if (isSentence) return tidyTitle(name);
  const plain = (s: string) => s.replace(/\u0001+/g, " \u0001 ").replace(/\([^)]*(?:%|points?|pts|in[- ]class|\u0001)[^)]*\)?/gi, " ")
    .replace(LATER, "\u0001").replace(/\b(?:in\s+(?:class|lab|lecture|recitation)|(?:at\s+the\s+)?(?:start|beginning|end)\s+of\s+(?:class|lab)|is|are|will\s+be|must\s+be|submit(?:ted)?|turn(?:ed)?\s+in|on\s+(?:brightspace|d2l|canvas|paper))\b/gi, " ")
    .replace(/\b(?:assigned|posted|released|available|opens?|closes?|scheduled|held|given|takes?\s+place|during)\b/gi, " ").replace(/\b(?:times?|dates?)(?:\s+and\s+(?:times?|dates?|place|room|location))?\b/gi, " ").replace(/\(\s*(?:tentative|tent\.)(?:\s+schedule)?\s*\)/gi, " ");
  let tail = plain(masked.slice(thing.end, end)).split(/[\u0001;•]|\bdue\b|\bdeadline\b/i)[0]
    .replace(/(?:[\s,;:(–—-]|\b(?:on|this|next|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)\b\.?)+$/i, "");
  if (tail.length > 42 || !/[a-z0-9]/i.test(tail)) tail = "";
  let lead = plain(masked.slice(start, thing.at)).split(/\u0001|[,;:/|•–—]|\bdue\b/i).at(-1)!.replace(/^[\s\d.)*-]+/, "").replace(/^(?:complete|finish|submit)\s+/i, "");
  if (/\d/.test(thing.text) || lead.trim().split(/\s+/).length > 3 || /\b(?:week|wk|the|and|of|for|to|your|our)\b/i.test(lead)) lead = "";
  return closeBracket(tidyTitle(`${lead}${name}${tail}`));
}
