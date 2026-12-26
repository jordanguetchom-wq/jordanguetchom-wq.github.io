// Recognises the work named in a piece of text: "HW2", "Final project report", "Midterm Exam 1".

import type { Kind } from "./types.js";

export interface Thing {
  at: number;
  end: number;
  text: string;
  kind: Kind;
  /** "midterms", "quizzes": more than one is meant. */
  many: boolean;
}

/** "3", "#3", "No. 3", "(3)", "3a", "II". Not "25%", "20 points", "5-7 pages" or "8:00". */
const NUMBER = "(?:\\s*[-(]?\\s*(?:#|no\\.?|number|num\\.?)?\\s*(?:\\d{1,2}[a-d]?|[IVX]{1,4})\\b\\)?(?!\\s*(?:[-–]\\s*\\d+\\s*)?(?:%|points?\\b|pts?\\b|pages?\\b|pp\\b|min(?:ute)?s?\\b|hours?\\b|days?\\b|weeks?\\b|words?\\b|students\\b)|\\s*(?:[/:]\\d|\\.\\d)))?";
const ADJ = "(?:final|term|group|team|design|critical|course|senior|capstone|semester|research|class|individual|mini|progress|written|oral|technical|engineering|rough|first|second|project|formal|complete|revised|short|annotated|preliminary|interim|midterm|reflection|reflective|response|reaction|position|analysis)";
const NOUN = "(?:projects?|prj|presentations?|papers?|essays?|reports?|proposals?|posters?|portfolios?|prototypes?|demos?|demonstrations?|milestones?|deliverables?|drafts?|memos?|case\\s+(?:stud(?:y|ies)|analys[ei]s)|abstracts?|outlines?|op-?eds?|podcasts?|bibliograph(?:y|ies)|design\\s+reviews?(?:\\s*#?\\d\\b)?(?:\\s+(?:slides|package|document))?)";
const LAB_NOUN = "(?:reports?|write-?ups?|notebooks?|assignments?|memos?|practicals?|worksheets?)";

const PATTERNS: [Kind, string][] = [
  ["exam", `(?:(?:comprehensive|cumulative|take-?home|in-?class|unit|evening|written|oral|make-?up)\\s+)*(?:(?:final|semester|mid-?\\s?term)\\s+)?(?:(?:essay|oral|written|lab|practical)\\s+)*exam(?:ination)?s?(?![a-z])${NUMBER}`], // "Exam2" has no space
  ["exam", "ex\\s?#?\\d{1,2}\\b(?!\\.\\d)"], // "EX1", but only in capitals: "ex 1" is an exercise
  ["exam", "(?:(?:lab|unit|module|skills?|coding|programming|practical)\\s+)*assess(?:ment)?\\.?\\s*#?\\s*\\d{1,2}\\b"],
  ["exam", `mid-?\\s?terms?(?![a-z])(?:\\s+(?:exam(?:ination)?|test)s?(?![a-z]))?${NUMBER}`],
  ["exam", `(?:(?:unit|chapter|major)\\s+tests?\\b${NUMBER}|tests?\\s*#?\\s*\\d{1,2}\\b)`],
  // "The final" is an exam only when nothing it could describe follows: not "final report" or "final op-ed".
  ["exam", "(?<!\\bpre-?\\s?)finals?\\b(?=\\s*(?:$|[^A-Za-z\\s]|(?:is|are|will|was|on|at|in|and|or|has|have|covers?|counts|due|takes|during|by|worth|held|scheduled|to|for|from|week\\s+of|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\\b))"],
  ["quiz", `(?:(?:reading|syllabus|online|weekly|lab|chapter|safety|in-?class)\\s+)*quiz(?:zes)?${NUMBER}`],
  ["homework", `(?:(?:written|online|weekly|programming|matlab|reading|computer|homework|hw|coding)\\s+)*(?:home\\s?works?|hmwk|hws?|h\\.w\\.|assignments?|asgn|problem\\s+sets?|p-?sets?)(?:\\s+sets?\\b)?${NUMBER}`],
  ["homework", "ps\\s*#?\\s*\\d{1,2}\\b"],
  ["lab", `pre-?\\s?labs?\\b${NUMBER}`],
  ["lab", `lab(?:oratory)?\\s+${LAB_NOUN}\\b${NUMBER}`],
  ["lab", `lab(?:oratory)?\\s*#?\\s*\\d{1,2}[a-d]?\\b(?:\\s+${LAB_NOUN}\\b)?`],
  ["project", `(?:${ADJ}\\s+)*${NOUN}\\b(?:\\s+(?:${ADJ}\\s+)*${NOUN}\\b)*${NUMBER}`],
  ["project", "proj\\.?\\s*#?\\s*\\d{1,2}\\b"],
  ["project", `(?:${ADJ}\\s+)*${NOUN}\\s+assignments?\\b${NUMBER}`], // "Memo assignment"
  ["project", `(?:milestone|deliverable)\\s*#?\\s*\\d{1,2}\\s*[,:(–—-]\\s*(?:${ADJ}\\s+)*${NOUN}\\b`], // "Milestone 3, prototype demo" is one thing
  ["project", `(?:${ADJ}\\s+)*${NOUN}\\s*[,:–—-]\\s*(?:(?:first|second|rough|full|complete|final|revised|initial)\\s+)*(?:draft|version|copy|submission|final(?=\\s*(?:$|[^A-Za-z\\s])))\\b`], // "Research paper, full draft"
  ["project", "(?:final|revised|corrected|complete)\\s+(?:version|copy|submission)\\b"],
  ["other", "discussions?\\s*#?\\s*\\d{1,2}\\b"],
  ["other", `(?:discussion\\s+(?:posts?|boards?|repl(?:y|ies)|questions?)|peer\\s+(?:reviews?|evaluations?|assessments?)|reflections?|journal\\s+entr(?:y|ies)|worksheets?|self-?assessments?)\\b${NUMBER}`],
];
const REGEXES = PATTERNS.map(([kind, source]) => [kind, new RegExp(`(?<![A-Za-z])${source}`, "gi")] as const);
/** "On paper" and "engineering paper" are how to hand it in, not what to hand in. */
const NOT_WORK = /(?:\b(?:on|graph|engineering|scratch|green|loose-?leaf|lined|of)\s+)$/i;

/** "Repair guide (final)" is a finished repair guide. "Exam 3 (final)" and "May 4 (final)" are the exam. */
const isFinished = (text: string, at: number, end: number) => /^\s*\)/.test(text.slice(end)) && /[a-z]{3}[^()\u0001]*\(\s*$/i.test(text.slice(0, at)) && !/\b(?:exam|test|mid-?term|week|class|lecture|session|[a-z]+day)s?\b[^()]*\(\s*$/i.test(text.slice(0, at));

export function findThings(text: string): Thing[] {
  const all: Thing[] = [];
  for (const [kind, re] of REGEXES) for (const m of text.matchAll(re)) {
    const found = m[0].replace(/\s+[ivx]+$/, "").trimEnd(), at = m.index!; // "exam I" has a number, "exam i" doesn't
    if (/^papers?$/i.test(found) && NOT_WORK.test(text.slice(0, at))) continue;
    if (/^ex\W?\d/i.test(found) && !found.startsWith("EX")) continue;
    if (/^final$/i.test(found) && isFinished(text, at, at + found.length)) continue;
    all.push({ at, end: at + found.length, text: found, kind, many: /(?:exams|terms|tests|quizzes|finals)$/i.test(found) });
  }
  // Where two overlap, the longer one knows more: "Lab 3 report" beats "report".
  all.sort((a, b) => (b.end - b.at) - (a.end - a.at));
  const kept: Thing[] = [];
  for (const t of all) if (kept.every((k) => t.end <= k.at || t.at >= k.end)) kept.push(t);
  return kept.sort((a, b) => a.at - b.at);
}

export function kindOf(title: string): Kind {
  const things = findThings(title);
  const best = (["quiz", "lab", "exam", "homework", "project", "other"] as Kind[]).find((k) => things.some((t) => t.kind === k));
  return best ?? (/^\s*read(?:ing)?s?\b/i.test(title) ? "reading" : "other");
}

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };
const FILLER = new Set("a an the of for on and to in at by with your due submission submit upload dropbox online assignment assignments homework hw set problem exam midterm mid term test quiz lab laboratory no number".split(" "));

/** What a title is about, with the wording ironed out: "HW04" and "Homework #4: Beams" are both homework 4. */
export function identify(title: string): { type: string; number: string | null; words: string[] } {
  const kind = kindOf(title), things = findThings(title);
  const main = things.find((t) => t.kind === kind);
  const type = kind === "exam" && /\bfinals?\b/i.test(title) ? "final" : kind === "exam" && /assess/i.test(main?.text ?? "") ? "assessment" : kind === "lab" && /\bpre-?\s?lab/i.test(title) ? "prelab" : kind;
  const raw = main && /(?:#|\s|[a-z.(-])(\d{1,2}[a-d]?|[IVX]{1,4})\)?$/i.exec(main.text)?.[1];
  const inside = main && !raw ? /\b(?:lab|milestone|deliverable)\s*#?\s*(\d{1,2}[a-d]?)\b/i.exec(main.text)?.[1] : undefined; // "Lab 3 report"
  const number = (raw ?? inside)?.toLowerCase() ?? null;
  const rest = main ? title.slice(0, main.at) + " " + (kind === "project" || kind === "other" ? main.text : "") + " " + title.slice(main.end) : title;
  const words = rest.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w) && w !== number);
  return { type, number: number && (ROMAN[number] ?? number.replace(/^0+(?=\d)/, "")), words };
}

/** What sets "Programming assignment 2" apart from other homework: "programming". */
export const detailsOf = (title: string): string[] => title.toLowerCase().replace(/[^a-z]+/g, " ").split(" ").map((w) => w.replace(/(?<=[a-z]{3})s$/, "")).filter((w) => w.length > 1 && !FILLER.has(w));
