// The Workload screen: each coming week is a mountain, and the taller it is, the more work it holds.
import { h, Fragment, useEffect, useRef, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, mondayOf, sayDay, sayShort } from "../days.js";
import { USUAL_HOURS, weeksAhead } from "../weeks.js";
import { ClassTag, Empty, Icon, KIND, KIND_ICON, Tile, Top, colourOf, plural } from "./parts.js";
import { useApp } from "./store.js";
const round = (n) => (n < 10 ? Math.round(n * 2) / 2 : Math.round(n));
const sayHours = (n) => `${round(n)} h`;
const sayWeek = (start) => { const end = addDays(start, 6); return `${sayShort(start)} – ${start.slice(5, 7) === end.slice(5, 7) ? +end.slice(8) : sayShort(end)}`; };
const nameOf = (w, weeks) => (w === weeks[0] ? "This week" : w === weeks[1] ? "Next week" : sayWeek(w.start));
const holds = (w) => [w.hours > 0 && `about ${plural(round(w.hours), "hour")} of work`, w.exams > 0 && plural(w.exams, "exam")].filter(Boolean).join(" and ");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function WorkloadScreen({ open }) {
    const { state, today } = useApp(), [picked, setPicked] = useState(null);
    const count = Math.max(6, Math.min(20, Math.floor(daysBetween(mondayOf(today), state.term.end) / 7) + 1)), weeks = weeksAhead(state.tasks, state.plans, today, count);
    const shown = weeks.find((w) => w.start === picked) ?? weeks[0], heavy = weeks.find((w) => w.heavy), task = (id) => state.tasks.find((t) => t.id === id);
    const advice = (w) => w.advice && `Start ${task(w.advice.task)?.kind === "exam" ? "studying for " : ""}${task(w.advice.task)?.title} ${w.advice.week === weeks[0].start ? "this week" : w.advice.week === weeks[1].start ? "next week" : `the week of ${sayShort(w.advice.week)}`}, while it's quieter.`;
    if (!weeks.some((w) => w.loads.length))
        return (h("div", { class: "workload" },
            h(Top, { title: "Workload" }),
            h(Empty, { icon: "mountains", title: "No climbs yet" },
                h("p", null, "Once your due dates are in, this shows which weeks will be heavy, early enough to do something about it."),
                h("button", { class: "strong", onClick: () => open.add() }, "Add due dates"))));
    return (h("div", { class: "workload" },
        h(Top, { title: "Workload" }),
        heavy ? (h("button", { class: "callout", onClick: () => setPicked(heavy.start) },
            h(Tile, { icon: "warning" }),
            h("span", { class: "words" },
                h("b", null, heavy === weeks[0] ? "This is a tough week" : heavy === weeks[1] ? "Next week is a tough one" : `The week of ${sayShort(heavy.start)} is a tough one`),
                h("span", null,
                    cap(holds(heavy)),
                    ". ",
                    advice(heavy))))) : h("p", { class: "lead" }, "No heavy weeks coming up."),
        h(Range, { weeks: weeks, shown: shown, onPick: setPicked }),
        h("p", { class: "key" },
            "Taller means more work. ",
            h("span", null,
                h(Icon, { name: "flag-pennant" }),
                " is an exam."),
            " Press a week to see what's in it."),
        h("section", { class: "week", "aria-live": "polite" },
            h("h2", null,
                nameOf(shown, weeks),
                shown !== weeks[0] && shown !== weeks[1] ? null : h("small", null, sayWeek(shown.start))),
            shown.loads.length ? h(Fragment, null,
                h("p", null,
                    holds(shown) ? `${cap(holds(shown))}.` : "Nothing big.",
                    shown !== heavy && shown.heavy && ` ${advice(shown) ?? ""}`),
                shown.hours > 0 && h(Split, { week: shown, courses: state.courses }),
                h("ul", { class: "rows" }, shown.loads.map((l) => h(LoadCard, { key: l.id, load: l, task: state.tasks.find((t) => t.id === l.task), course: state.courses.find((c) => c.id === l.course), open: open, today: today })))) : h("p", null, "Nothing on the list for this week.")),
        h("p", { class: "grey" },
            "The hours are rough guesses: ",
            ["homework", "quiz", "lab", "exam", "project"].map((k) => `${KIND[k].toLowerCase()} ${USUAL_HOURS[k]}`).join(", "),
            ". Open anything on your list to put in your own number.")));
}
const COLUMN = 60, GROUND = 200, TALLEST = 150;
/** The mountains. A tall one with snow on top is a heavy week, and a flag is an exam. */
function Range({ weeks, shown, onPick }) {
    const most = Math.max(10, ...weeks.map((w) => w.hours)), tall = (w) => (w.hours ? Math.max(10, (w.hours / most) * TALLEST) : 0);
    const box = useRef(null), moved = useRef(false);
    useEffect(() => { if (moved.current)
        box.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); moved.current = true; }, [shown.start]);
    const peaks = weeks.map((w, i) => ({ w, x: (i + 0.5) * COLUMN, top: GROUND - tall(w), size: tall(w) })).filter((p) => p.size).sort((a, b) => b.size - a.size);
    return (h("div", { class: "range" },
        h("div", { class: "track", style: { minWidth: `${weeks.length * 48}px` } },
            h("svg", { viewBox: `0 0 ${weeks.length * COLUMN} ${GROUND}`, preserveAspectRatio: "none", "aria-hidden": "true" }, peaks.map(({ w, x, top, size }) => (h("g", { key: w.start, class: w === shown ? "on" : "" },
                h("path", { class: "lit", d: `M${x} ${top}L${x - 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z` }),
                h("path", { class: "shade", d: `M${x} ${top}L${x + 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z` }),
                w.heavy && h("path", { class: "snow", d: `M${x} ${top}L${x - 10.5} ${top + size * 0.25}L${x - 4} ${top + size * 0.2}L${x + 1} ${top + size * 0.29}L${x + 5} ${top + size * 0.2}L${x + 10.5} ${top + size * 0.25}z` }))))),
            h("ol", { ref: box }, weeks.map((w, i) => (h("li", { key: w.start },
                h("button", { "aria-pressed": w === shown, "aria-label": `${nameOf(w, weeks)}, ${holds(w) || "nothing due"}${w.heavy ? ", heavy" : ""}`, onClick: () => onPick(w.start) },
                    h("span", { class: "hours", style: { bottom: `${tall(w)}px` } },
                        h("b", null, w.hours ? `${round(w.hours)}h` : ""),
                        w.exams > 0 && h(Icon, { name: "flag-pennant" })),
                    h("span", { class: "name" }, i === 0 ? "Now" : i === 1 ? "Next" : sayShort(w.start))))))))));
}
/** How a week splits between classes, always in the same order. */
function Split({ week, courses }) {
    const pieces = [...courses, undefined].map((c) => {
        const mine = week.loads.filter((l) => (c ? l.course === c.id : !courses.some((x) => x.id === l.course)) && l.hours > 0);
        return { c, hours: mine.reduce((sum, l) => sum + l.hours, 0), titles: mine.map((l) => l.title) };
    }).filter((p) => p.hours > 0);
    return (h("div", { class: "split" },
        h("span", { class: "bar" }, pieces.map((p) => h("i", { key: p.c?.id ?? "none", style: { ...colourOf(p.c), flexGrow: p.hours }, title: `${p.c?.short ?? "No class"}, ${sayHours(p.hours)}: ${p.titles.join(", ")}` }))),
        h("ul", null, pieces.map((p) => h("li", { key: p.c?.id ?? "none" },
            p.c ? h(ClassTag, { course: p.c }) : h("span", { class: "class" }, "No class"),
            " ",
            sayHours(p.hours))))));
}
function LoadCard({ load, task, course, open, today }) {
    return (h("li", { class: "row", style: colourOf(course) },
        h("button", { class: "open", onClick: () => open.task(load.task) },
            h(Tile, { icon: load.what === "study" ? "brain" : load.what === "step" ? "flag-pennant" : KIND_ICON[task?.kind ?? "other"] }),
            h("span", { class: "words" },
                h("b", { class: "title" }, load.title),
                h("span", { class: "meta" },
                    course && h("span", null, course.short),
                    h("span", null, sayDay(load.day, today)))),
            h("span", { class: "takes" }, load.hours ? sayHours(load.hours) : "Exam"))));
}
