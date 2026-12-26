// Lines and cells that are little lists, where a label says what each part is for:
// "W: Quiz 1; F: Lab report" and "Due in Canvas: Quiz 2, Homework 1".

import { WEEKDAY, weekdayNumber } from "./findDates.js";

const LETTERS: Record<string, number> = { M: 1, T: 2, TU: 2, W: 3, TH: 4, R: 4, F: 5, SA: 6, SU: 0 };
const DAY_LABEL = new RegExp(`(?:^|[;•.])[\\s;•]*(?:${WEEKDAY}(?:\\s*\\((?:M|Tu?|W|Th|R|F)\\))?|(M|Tu|T|W|Th|R|F|Sa|Su))\\s*:\\s*`, "gi");

/** What a week's cell says for each day. Empty unless it names two days or more. */
export function partsByDay(cell: string): { weekday: number; text: string }[] {
  const labels = [...cell.matchAll(DAY_LABEL)].filter((m) => m[1] || /^[A-Z]/.test(m[2]));
  if (labels.length < 2) return [];
  return labels.map((m, i) => ({
    weekday: m[1] ? weekdayNumber(m[1]) : LETTERS[m[2].toUpperCase()],
    text: cell.slice(m.index + m[0].length, labels[i + 1]?.index).replace(/^[\s;-]+|[\s;.]+$/g, ""),
  })).filter((p) => /[a-z]{3}/i.test(p.text));
}

const WHERE = "(?:\\s+(?:in|on|via)\\s+[A-Z]\\w+)?", ABOUT = "(?:(?:Course\\s+)?(?:Materials?|Topics?|Content|Sections?)(?:\\s+(?:to\\s+Cover|Covered))?|Readings?|Lecture|In\\s+Class|Notes?)";
/** "Due:", "Due in Canvas:" and "WebAssign Due:" */
const DUE_LABEL = new RegExp(`(?:\\b[A-Z]\\w+\\s+)?\\b[Dd]ue${WHERE}\\s*:\\s*`, "g");
const ANY_LABEL = new RegExp(`(?:\\b\\d{3,4}\\s+)?\\b(?:[A-Z]\\w+\\s+[Dd]ue|[Dd]ue${WHERE}|${ABOUT})\\s*:`);

/** Everything a line lists after "Due:". */
export function dueLists(line: string): string[] {
  const names: string[] = [];
  for (const m of line.matchAll(DUE_LABEL)) {
    const rest = line.slice(m.index + m[0].length), end = rest.search(ANY_LABEL);
    for (const name of (end < 0 ? rest : rest.slice(0, end)).split(/[,;]\s+/).map((s) => s.trim().replace(/[.,;]$/, "")).filter((s) => /\w/.test(s))) {
      const part = /^(?:pt|part)\.?\s*\d+$/i.test(name) && names.at(-1)?.replace(/\s*\b(?:pt|part)\.?\s*\d+$/i, ""); // "Sec 1.1 Pt 1, Pt 2"
      if (name.split(/\s+/).length > 9) return []; // a sentence, not a list of names
      names.push(part ? `${part} ${name}` : name);
    }
  }
  return names;
}
