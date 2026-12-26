// The Grades screen: where a class stands, and what's needed to finish where you want.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { categoryPercent, finish, hasLeft, letterFor, needed, sayPercent, SCALE, standing, weightTotal } from "../grades.js";
import { newId } from "../match.js";
import { patch } from "../state.js";
import type { Category, Course, GradeBook, GradeItem } from "../types.js";
import type { Open } from "./app.js";
import { Field, NumberInput, colourOf, plural } from "./parts.js";
import { change, useApp } from "./store.js";

export function GradesScreen({ open }: { open: Open }) {
  const { state } = useApp(), [picked, setPicked] = useState<string | null>(null);
  const course = state.courses.find((c) => c.id === picked) ?? state.courses[0];
  return (
    <div class="grades">
      <header class="top"><h1>Grades</h1></header>
      {!course ? <p class="empty">Add a class first, on the <a href="#classes">Classes</a> screen or by importing something.</p> : <>
        {state.courses.length > 1 && <div class="filter" role="group" aria-label="Class">{state.courses.map((c) => <button key={c.id} class="class" style={colourOf(c)} aria-pressed={c.id === course.id} onClick={() => setPicked(c.id)}>{c.short}</button>)}</div>}
        <Book key={course.id} course={course} open={open} />
      </>}
    </div>
  );
}

function Book({ course, open }: { course: Course; open: Open }) {
  const g = course.grades, now = standing(g), total = weightTotal(g);
  const set = (more: Partial<GradeBook>, say?: string) => change((s) => ({ ...s, courses: patch(s.courses, course.id, { grades: { ...g, ...more } }) }), say);
  const setCategory = (id: string, more: Partial<Category>) => set({ categories: g.categories.map((c) => (c.id === id ? { ...c, ...more } : c)) });
  const add = (...names: [string, number][]) => set({ categories: [...g.categories, ...names.map(([name, weight]) => ({ id: newId(), name, weight, items: [], dropLowest: 0, byPoints: false, extra: false }))] });
  if (!g.categories.length) return (
    <section class="group"><h2>{course.name}</h2>
      <p>How is this class graded? The syllabus usually has a table, like Homework 20%, Exams 50%. Import the syllabus and it fills this in for you.</p>
      <p class="buttons"><button class="strong" onClick={() => open.add()}>Import the syllabus</button><button onClick={() => add(["Homework", 20], ["Midterms", 45], ["Final exam", 35])}>Set it up by hand</button></p></section>
  );
  return (
    <div class="book">
      <div>
      <section class="standing">
        <p class="score"><b>{now.percent === null ? "–" : `${sayPercent(now.percent)}%`}</b>{now.letter && <span>{now.letter}</span>}</p>
        <p>{now.percent === null ? `Add a score in ${course.name} to see where you stand.` : <>So far in {course.name}. {now.graded > 0.999 && !g.categories.some(hasLeft) ? "Everything is graded." : `Based on parts worth ${Math.round(now.graded * 100)}% of the grade.`}</>}</p>
      </section>
      <Need g={g} onTarget={(target) => set({ target })} />
      </div>
      <div>
      <section class="group"><h2>Scores</h2>
        {Math.abs(total - 100) > 0.01 && <p class="notice"><span>These weights add up to {sayPercent(total)}, not 100. That's fine if your class uses points. If not, one is off or missing.</span></p>}
        {g.categories.map((c) => <CategoryBox key={c.id} c={c} onSet={(more) => setCategory(c.id, more)} onRemove={() => set({ categories: g.categories.filter((x) => x.id !== c.id) }, `Removed ${c.name}`)} />)}
        <p><button onClick={() => add(["New category", 0])}>Add a category</button></p>
      </section>
      <details><summary>Letter grades</summary>
        <p class="grey">The lowest percentage for each letter. Check it against your syllabus.</p>
        <div class="scale">{g.scale.map(([letter, from], i) => letter === "F" ? null : <Field key={letter} label={letter}><NumberInput label={`Lowest for ${letter}`} value={from} max={200} onSet={(n) => n !== null && set({ scale: g.scale.map((r, j) => (j === i ? [letter, n] : r)) })} /></Field>)}</div>
        <p class="buttons">
          <button onClick={() => set({ scale: SCALE.map(([l, n]) => [l, n]) })}>With plus and minus</button>
          <button onClick={() => set({ scale: [["A", 90], ["B", 80], ["C", 70], ["D", 60], ["F", 0]], target: g.target[0] })}>Only whole letters</button></p>
      </details>
      </div>
    </div>
  );
}

/** What's needed on one part to finish with each letter, and a slider to try scores out. */
function Need({ g, onTarget }: { g: GradeBook; onTarget: (letter: string) => void }) {
  const open = g.categories.filter((c) => hasLeft(c) && c.weight > 0), [chosen, setChosen] = useState<string | null>(null), [guess, setGuess] = useState(85), [all, setAll] = useState(false);
  if (!open.length) return null;
  const on = open.find((c) => c.id === chosen) ?? open.find((c) => /final/i.test(c.name) && !c.extra) ?? [...open].sort((a, b) => b.weight - a.weight)[0];
  const letters = g.scale.filter(([l]) => l !== "F"), goal = letters.find(([l]) => l === g.target) ?? letters[0];
  const what = !on.items.length || on.items.every((i) => i.score === null) ? on.name : `the rest of ${on.name}`;
  const say = (n: number | null) => (n === null ? "–" : n === 0 ? "Safe already" : n > 100 ? "Out of reach" : `${sayUp(n)}%`), needs = needed(g, on.id, goal[1]);
  const others = open.filter((c) => c.id !== on.id && !c.extra), now = standing(g).percent;
  const empty = others.filter((c) => categoryPercent(c) === null), end = finish(g, (c) => (c.id === on.id ? guess : categoryPercent(c) === null && !c.extra ? now ?? guess : null));
  // From the top down to the first one that's safe already.
  const safe = letters.findIndex(([, from]) => needed(g, on.id, from) === 0), rows = safe < 0 ? letters : letters.slice(0, safe + 1), shown = all ? rows : rows.slice(0, 6);
  return (
    <section class="need">
      <h2>What do I need?</h2>
      <p class="sentence">To finish with <select aria-label="Goal" value={goal[0]} onChange={(e) => onTarget(e.currentTarget.value)}>{letters.map(([l]) => <option key={l}>{l}</option>)}</select> on <select aria-label="Which part" value={on.id} onChange={(e) => setChosen(e.currentTarget.value)}>{open.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select> you need</p>
      <p class={`answer${needs !== null && needs > 100 ? " bad" : ""}`}><b>{say(needs)}</b></p>
      {empty.length > 0 && <p class="grey">{now === null ? `This assumes you score the same on ${empty.map((c) => c.name).join(" and ")}.` : `This assumes ${empty.map((c) => c.name).join(" and ")} go${empty.length > 1 || /s$/.test(empty[0].name) ? "" : "es"} like the rest so far, at ${sayPercent(now)}%.`}</p>}
      <div class="try"><label for="guess">If I get <b>{guess}%</b> on {what}, I finish with <b>{end === null ? "–" : `${letterFor(end, g.scale)}, ${sayPercent(end)}%`}</b></label>
        <input id="guess" type="range" min="0" max="100" value={guess} onInput={(e) => setGuess(e.currentTarget.valueAsNumber)} /></div>
      <table><caption class="hidden">Needed on {what} for each letter</caption><thead><tr><th scope="col">To finish with</th><th scope="col">Needed on {what}</th></tr></thead>
        <tbody>{shown.map(([l, from]) => <tr key={l} class={l === goal[0] ? "goal" : ""}><th scope="row">{l} <small>{sayPercent(from)}% and up</small></th><td>{say(needed(g, on.id, from))}</td></tr>)}</tbody></table>
      {rows.length > shown.length && <button class="link" onClick={() => setAll(true)}>Show lower grades too</button>}
    </section>
  );
}
/** A needed score is rounded up, so hitting the number shown is always enough. */
const sayUp = (n: number) => String(Math.ceil(n * 10 - 1e-6) / 10);

function CategoryBox({ c, onSet, onRemove }: { c: Category; onSet: (more: Partial<Category>) => void; onRemove: () => void }) {
  const percent = categoryPercent(c), graded = c.items.filter((i) => i.score !== null).length;
  const setItem = (id: string, more: Partial<GradeItem>) => onSet({ items: c.items.map((i) => (i.id === id ? { ...i, ...more } : i)) });
  const add = () => {
    const last = c.items.at(-1), number = last && /^(.*?)(\d+)$/.exec(last.name), one = c.name.replace(/zes$/i, "z").replace(/s$/i, "");
    onSet({ items: [...c.items, { id: newId(), name: number ? number[1] + (+number[2] + 1) : `${one || "Item"} ${c.items.length + 1}`, score: null, outOf: last?.outOf ?? 100 }] });
  };
  return (
    <details class="category">
      <summary><span><b>{c.name}</b><small>{c.extra ? "Extra credit, " : ""}{sayPercent(c.weight)}% of the grade, {graded ? plural(graded, "score") : "no scores yet"}</small></span><b>{percent === null ? "–" : `${sayPercent(percent)}%`}</b></summary>
      <ul class="items">{c.items.map((i) => (
        <li key={i.id}><input type="text" aria-label="Name" value={i.name} onChange={(e) => setItem(i.id, { name: e.currentTarget.value.trim() || i.name })} />
          <NumberInput label={`Score for ${i.name}`} placeholder="–" value={i.score} onSet={(score) => setItem(i.id, { score })} /><span>out of</span><NumberInput label={`${i.name} is out of`} value={i.outOf} min={0.01} onSet={(n) => n && setItem(i.id, { outOf: n })} />
          <button class="quiet" aria-label={`Remove ${i.name}`} onClick={() => onSet({ items: c.items.filter((x) => x.id !== i.id) })}>×</button></li>))}
      </ul>
      <p><button onClick={add}>Add a score</button></p>
      <div class="grid">
        <Field label="Category name"><input type="text" value={c.name} onChange={(e) => onSet({ name: e.currentTarget.value.trim() || c.name })} /></Field>
        <Field label="Weight, %"><NumberInput label="Weight" value={c.weight} max={1000} onSet={(n) => onSet({ weight: n ?? 0 })} /></Field>
        <Field label="Drop the lowest"><NumberInput label="How many of the lowest to drop" value={c.dropLowest} max={20} step="1" onSet={(n) => onSet({ dropLowest: Math.round(n ?? 0) })} /></Field>
      </div>
      <label class="check"><input type="checkbox" checked={c.byPoints} onChange={(e) => onSet({ byPoints: e.currentTarget.checked })} /><span>Bigger ones count more (add up the points)</span></label>
      <label class="check"><input type="checkbox" checked={c.extra} onChange={(e) => onSet({ extra: e.currentTarget.checked })} /><span>Extra credit, on top of the 100%</span></label>
      <p><button class="danger" onClick={onRemove}>Remove this category</button></p>
    </details>
  );
}
