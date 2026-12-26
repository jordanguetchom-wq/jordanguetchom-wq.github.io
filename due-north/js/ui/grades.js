// The Grades screen: where a class stands, and what's needed to finish where you want.
import { h, Fragment, useState } from "../../vendor/preact.js";
import { categoryPercent, finish, hasLeft, letterFor, needed, sayPercent, SCALE, standing, weightTotal } from "../grades.js";
import { newId } from "../match.js";
import { patch } from "../state.js";
import { Empty, Field, Icon, NumberInput, Top, colourOf, plural } from "./parts.js";
import { change, useApp } from "./store.js";
export function GradesScreen({ open, id }) {
    const { state } = useApp(), course = state.courses.find((c) => c.id === id);
    if (course)
        return (h("div", { class: "grades" },
            h(Top, { title: course.name, back: ["#grades", "All grades"] }),
            h(Book, { key: course.id, course: course, open: open })));
    return (h("div", { class: "grades" },
        h(Top, { title: "Grades" }),
        !state.courses.length ? h(Empty, { icon: "exam", title: "No classes yet" },
            h("p", null, "Add your classes and this keeps your grade in each one, and tells you what you need on the final."),
            h("a", { class: "button strong", href: "#setup" }, "Add my classes")) : h(Fragment, null,
            h("p", { class: "lead" }, "Pick a class to put in scores, or to see what you need on the final."),
            h("ul", { class: "report" }, state.courses.map((c) => {
                const now = standing(c.grades);
                return (h("li", { key: c.id },
                    h("a", { href: `#grades/${c.id}`, style: colourOf(c) },
                        h(Ring, { percent: now.percent, letter: now.letter }),
                        h("span", { class: "words" },
                            h("b", null, c.name),
                            h("small", null, !c.grades.categories.length ? "Not set up yet" : now.percent === null ? "No scores yet" : now.graded > 0.999 ? `${sayPercent(now.percent)}%` : `${sayPercent(now.percent)}% so far, ${Math.round((1 - now.graded) * 100)}% still to come`)),
                        h(Icon, { name: "caret-right-bold" }))));
            })))));
}
/** A grade as a ring that fills up, with the letter in the middle. */
function Ring({ percent, letter }) {
    const length = 2 * Math.PI * 42;
    return (h("span", { class: "ring" },
        h("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" },
            h("circle", { cx: "50", cy: "50", r: "42" }),
            percent !== null && percent > 0 && h("circle", { class: "arc", cx: "50", cy: "50", r: "42", "stroke-dasharray": `${(Math.min(100, percent) / 100) * length} ${length}` })),
        h("b", null, letter ?? "–")));
}
function Book({ course, open }) {
    const g = course.grades, now = standing(g), total = weightTotal(g);
    const set = (more, say) => change((s) => ({ ...s, courses: patch(s.courses, course.id, { grades: { ...g, ...more } }) }), say);
    const setCategory = (id, more) => set({ categories: g.categories.map((c) => (c.id === id ? { ...c, ...more } : c)) });
    const add = (...names) => set({ categories: [...g.categories, ...names.map(([name, weight]) => ({ id: newId(), name, weight, items: [], dropLowest: 0, byPoints: false, extra: false }))] });
    if (!g.categories.length)
        return (h(Empty, { icon: "exam", title: "How is this class graded?" },
            h("p", null, "The syllabus usually has a table, like Homework 20%, Exams 50%. Add the syllabus and it fills this in for you."),
            h("button", { class: "strong", onClick: () => open.add({ view: "syllabus", course: course.id }) }, "Add the syllabus"),
            h("button", { onClick: () => add(["Homework", 20], ["Midterms", 45], ["Final exam", 35]) }, "Set it up by hand")));
    return (h("div", { class: "book", style: colourOf(course) },
        h("div", null,
            h("section", { class: "standing" },
                h(Ring, { percent: now.percent, letter: now.letter }),
                h("p", null,
                    now.percent === null ? h("b", null, "No scores yet") : h("b", null,
                        sayPercent(now.percent),
                        "%"),
                    h("span", null, now.percent === null ? "Add a score below to see where you stand." : now.graded > 0.999 && !g.categories.some(hasLeft) ? "Final. Everything is graded." : `So far. ${Math.round((1 - now.graded) * 100)}% of the grade is still to come.`))),
            h(Need, { g: g, onTarget: (target) => set({ target }) })),
        h("div", null,
            h("section", { class: "group" },
                h("h2", null, "Scores"),
                h("p", { class: "grey" }, "Open one to add what you got."),
                Math.abs(total - 100) > 0.01 && h("p", { class: "notice" },
                    h("span", null,
                        "These weights add up to ",
                        sayPercent(total),
                        ", not 100. That's fine if your class uses points. If not, one is off or missing.")),
                g.categories.map((c) => h(CategoryBox, { key: c.id, c: c, onSet: (more) => setCategory(c.id, more), onRemove: () => set({ categories: g.categories.filter((x) => x.id !== c.id) }, `Removed ${c.name}`) })),
                h("p", null,
                    h("button", { onClick: () => add(["New category", 0]) },
                        h(Icon, { name: "plus-bold" }),
                        "Add a category"))),
            h("details", { class: "plain" },
                h("summary", null, "Letter grades"),
                h("p", { class: "grey" }, "The lowest percentage for each letter. Check it against your syllabus."),
                h("div", { class: "scale" }, g.scale.map(([letter, from], i) => letter === "F" ? null : h(Field, { key: letter, label: letter },
                    h(NumberInput, { label: `Lowest for ${letter}`, value: from, max: 200, onSet: (n) => n !== null && set({ scale: g.scale.map((r, j) => (j === i ? [letter, n] : r)) }) })))),
                h("p", { class: "buttons" },
                    h("button", { onClick: () => set({ scale: SCALE.map(([l, n]) => [l, n]) }) }, "With plus and minus"),
                    h("button", { onClick: () => set({ scale: [["A", 90], ["B", 80], ["C", 70], ["D", 60], ["F", 0]], target: g.target[0] }) }, "Only whole letters"))))));
}
/** What's needed on one part to finish with each letter, and a slider to try scores out. */
function Need({ g, onTarget }) {
    const open = g.categories.filter((c) => hasLeft(c) && c.weight > 0), [chosen, setChosen] = useState(null), [guess, setGuess] = useState(85), [all, setAll] = useState(false);
    if (!open.length)
        return null;
    const on = open.find((c) => c.id === chosen) ?? open.find((c) => /final/i.test(c.name) && !c.extra) ?? [...open].sort((a, b) => b.weight - a.weight)[0];
    const letters = g.scale.filter(([l]) => l !== "F"), goal = letters.find(([l]) => l === g.target) ?? letters[0];
    const what = !on.items.length || on.items.every((i) => i.score === null) ? on.name : `the rest of ${on.name}`;
    const say = (n) => (n === null ? "–" : n === 0 ? "Safe already" : n > 100 ? "Out of reach" : `${sayUp(n)}%`), needs = needed(g, on.id, goal[1]);
    const others = open.filter((c) => c.id !== on.id && !c.extra), now = standing(g).percent;
    const empty = others.filter((c) => categoryPercent(c) === null), end = finish(g, (c) => (c.id === on.id ? guess : categoryPercent(c) === null && !c.extra ? now ?? guess : null));
    // From the top down to the first one that's safe already.
    const safe = letters.findIndex(([, from]) => needed(g, on.id, from) === 0), rows = safe < 0 ? letters : letters.slice(0, safe + 1), shown = all ? rows : rows.slice(0, 6);
    return (h("section", { class: "need" },
        h("div", { class: "ask" },
            h("h2", null, "What do I need?"),
            h("p", { class: "sentence" },
                "To finish with ",
                h("select", { "aria-label": "Goal", value: goal[0], onChange: (e) => onTarget(e.currentTarget.value) }, letters.map(([l]) => h("option", { key: l }, l))),
                " you need"),
            h("p", { class: "answer" },
                h("b", null, say(needs))),
            h("p", { class: "sentence" },
                "on ",
                h("select", { "aria-label": "Which part", value: on.id, onChange: (e) => setChosen(e.currentTarget.value) }, open.map((c) => h("option", { key: c.id, value: c.id }, c.name))))),
        empty.length > 0 && h("p", { class: "grey" }, now === null ? `This assumes you score the same on ${empty.map((c) => c.name).join(" and ")}.` : `This assumes ${empty.map((c) => c.name).join(" and ")} go${empty.length > 1 || /s$/.test(empty[0].name) ? "" : "es"} like the rest so far, at ${sayPercent(now)}%.`),
        h("div", { class: "try" },
            h("label", { for: "guess" },
                h("span", null,
                    "If I get ",
                    h("b", null,
                        guess,
                        "%"),
                    " on ",
                    what),
                h("span", null,
                    "I finish with ",
                    h("b", null, end === null ? "–" : `${letterFor(end, g.scale)}, ${sayPercent(end)}%`))),
            h("input", { id: "guess", type: "range", style: { "--at": `${guess}%` }, min: "0", max: "100", value: guess, onInput: (e) => setGuess(e.currentTarget.valueAsNumber) })),
        h("table", null,
            h("caption", { class: "hidden" },
                "Needed on ",
                what,
                " for each letter"),
            h("thead", null,
                h("tr", null,
                    h("th", { scope: "col" }, "To finish with"),
                    h("th", { scope: "col" },
                        "Needed on ",
                        what))),
            h("tbody", null, shown.map(([l, from]) => h("tr", { key: l, class: l === goal[0] ? "goal" : "" },
                h("th", { scope: "row" },
                    l,
                    " ",
                    h("small", null,
                        sayPercent(from),
                        "% and up")),
                h("td", null, say(needed(g, on.id, from))))))),
        rows.length > shown.length && h("button", { class: "link", onClick: () => setAll(true) }, "Show lower grades too")));
}
/** A needed score is rounded up, so hitting the number shown is always enough. */
const sayUp = (n) => String(Math.ceil(n * 10 - 1e-6) / 10);
function CategoryBox({ c, onSet, onRemove }) {
    const percent = categoryPercent(c), graded = c.items.filter((i) => i.score !== null).length;
    const setItem = (id, more) => onSet({ items: c.items.map((i) => (i.id === id ? { ...i, ...more } : i)) });
    const add = () => {
        const last = c.items.at(-1), number = last && /^(.*?)(\d+)$/.exec(last.name), one = c.name.replace(/zes$/i, "z").replace(/s$/i, "");
        onSet({ items: [...c.items, { id: newId(), name: number ? number[1] + (+number[2] + 1) : `${one || "Item"} ${c.items.length + 1}`, score: null, outOf: last?.outOf ?? 100 }] });
    };
    return (h("details", { class: "category" },
        h("summary", null,
            h("span", { class: "words" },
                h("b", null, c.name),
                h("small", null,
                    c.extra ? "Extra credit, " : "",
                    sayPercent(c.weight),
                    "% of the grade, ",
                    graded ? plural(graded, "score") : "no scores yet")),
            h("b", null, percent === null ? "–" : `${sayPercent(percent)}%`),
            h(Icon, { name: "caret-down-bold" })),
        h("ul", { class: "items" }, c.items.map((i) => (h("li", { key: i.id },
            h("input", { type: "text", "aria-label": "Name", value: i.name, onChange: (e) => setItem(i.id, { name: e.currentTarget.value.trim() || i.name }) }),
            h(NumberInput, { label: `Score for ${i.name}`, placeholder: "\u2013", value: i.score, onSet: (score) => setItem(i.id, { score }) }),
            h("span", null, "out of"),
            h(NumberInput, { label: `${i.name} is out of`, value: i.outOf, min: 0.01, onSet: (n) => n && setItem(i.id, { outOf: n }) }),
            h("button", { class: "round", "aria-label": `Remove ${i.name}`, onClick: () => onSet({ items: c.items.filter((x) => x.id !== i.id) }) },
                h(Icon, { name: "x-bold" })))))),
        h("p", null,
            h("button", { class: "strong", onClick: add },
                h(Icon, { name: "plus-bold" }),
                "Add a score")),
        h("div", { class: "grid" },
            h(Field, { label: "Category name" },
                h("input", { type: "text", value: c.name, onChange: (e) => onSet({ name: e.currentTarget.value.trim() || c.name }) })),
            h(Field, { label: "Weight, %" },
                h(NumberInput, { label: "Weight", value: c.weight, max: 1000, onSet: (n) => onSet({ weight: n ?? 0 }) })),
            h(Field, { label: "Drop the lowest" },
                h(NumberInput, { label: "How many of the lowest to drop", value: c.dropLowest, max: 20, step: "1", onSet: (n) => onSet({ dropLowest: Math.round(n ?? 0) }) }))),
        h("label", { class: "check" },
            h("input", { type: "checkbox", checked: c.byPoints, onChange: (e) => onSet({ byPoints: e.currentTarget.checked }) }),
            h("span", null, "Bigger ones count more (add up the points)")),
        h("label", { class: "check" },
            h("input", { type: "checkbox", checked: c.extra, onChange: (e) => onSet({ extra: e.currentTarget.checked }) }),
            h("span", null, "Extra credit, on top of the 100%")),
        h("p", null,
            h("button", { class: "danger", onClick: onRemove }, "Remove this category"))));
}
