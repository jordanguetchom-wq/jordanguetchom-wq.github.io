// Spots sentences that say when work is due without giving a date, like "Lab reports are due one week after the lab".
// No date can be worked out from them, but the person should know they're there.

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b";
/** It asks for something. */
const ASKS = /\bdue\b|\b(?:must|should|will|(?:is|are)\s+to)\s+be\s+(?:submitted|turned\s+in|handed\s+in|uploaded|collected)\b|\bdeadline\s+(?:for|is)\b|^\W*(?:submit|turn\s+in|hand\s+in|upload|bring)\b|\bby\s+(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/i;
/** It says when, in a way. */
const WHEN = /\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)days?|weeks?|weekly|after|before|following|next|each|every|within|break|last|first|(?:start|beginning|end|middle)\s+of|final\s+(?:class|meeting|lecture|lab|session|exam))\b|\bat\s+(?:the\s+time\s+of\s+)?the\s+final\b/i;
/** The same, but these need their capitals: "may" is a verb. */
const NAMED = new RegExp(`\\b${MONTH}|\\b(?:MWF|MW|WF|TR|TTh|TuTh|Mon|Tues?|Wed|Thurs?|Fri|Sat|Sun)\\b`);
/** Rules about late work, regrades and so on. */
const POLICY = /\b(?:if|no|not|unless|without|penalt(?:y|ies)|los(?:e|es|t)|accept(?:ed)?|extensions?|miss(?:ed|ing)?|make-?up|zero|can(?:not)?|once|when|due\s+dates?|regrades?|requests?|questions?|grades?|returned|posted)\b|\b(?:after|before|until)\b[^.]{0,40}\b(?:is|are)\s+due\b/i;
const LATE_WORK = new RegExp(`\\b[Ll]ate\\b(?!\\s+(?:in\\s+)?${MONTH})|\\bmay\\b`);

/** `happens` is for exams and presentations, which nobody calls "due". */
export const tellsWhen = (text: string, happens = false): boolean =>
  (happens || ASKS.test(text)) && (WHEN.test(text) || NAMED.test(text)) && !POLICY.test(text) && !LATE_WORK.test(text);
