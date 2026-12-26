// The Grades screen: where a class stands, and what's needed to finish where you want.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { categoryPercent, finish, hasLeft, letterFor, needed, sayPercent, SCALE, standing, weightTotal } from "../grades.js";
import { newId } from "../match.js";
import { patch } from "../state.js";
import type { Category, Course, GradeBook, GradeItem } from "../types.js";
import type { Open } from "./app.js";
import { Empty, Field, Icon, NumberInput, Top, colourOf, plural } from "./parts.js";
import { change, useApp } from "./store.js";

export function GradesScreen({ open, id }: { open: Open; id: string | null }) {
  const { state } = useApp(), course = state.courses.find((c) => c.id === id);
  if (course) return (
    <div class="grades">
      <Top title={course.name} back={["#grades", "All grades"]} />
      <Book key={course.id} course={course} open={open} />
    </div>
  );
  return (
    <div class="grades">
      <Top title="Grades" />
      {!state.courses.length ? <Empty icon="exam" title="No classes yet"><p>Add your classes and this keeps your grade in each one, and tells you what you need on the final.</p><a class="button strong" href="#setup">Add my classes</a></Empty> : <>
        <p class="lead">Pick a class to put in scores, or to see what you need on the final.</p>
        <ul class="report">{state.courses.map((c) => {
          const now = standing(c.grades);
          return (
            <li key={c.id}><a href={`#grades/${c.id}`} style={colourOf(c)}>
              <Ring percent={now.percent} letter={now.letter} />
              <span class="words"><b>{c.name}</b><small>{!c.grades.categories.length ? "Not set up yet" : now.percent === null ? "No scores yet" : now.graded > 0.999 ? `${sayPercent(now.percent)}%` : `${sayPercent(now.percent)}% so far, ${Math.round((1 - now.graded) * 100)}% still to come`}</small></span><Icon name="caret-right-bold" />
            </a></li>
          );
        })}</ul></>}
    </div>
  );
}

/** A grade as a ring that fills up, with the letter in the middle. */
function Ring({ percent, letter }: { percent: number | null; letter: string | null }) {
  const length = 2 * Math.PI * 42;
  return (
    <span class="ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" />{percent !== null && percent > 0 && <circle class="arc" cx="50" cy="50" r="42" stroke-dasharray={`${(Math.min(100, percent) / 100) * length} ${length}`} />}</svg><b>{letter ?? "–"}</b></span>
  );
}

function Book({ course, open }: { course: Course; open: Open }) {
  const g = course.grades, now = standing(g), total = weightTotal(g);
  const set = (more: Partial<GradeBook>, say?: string) => change((s) => ({ ...s, courses: patch(s.courses, course.id, { grades: { ...g, ...more } }) }), say);
  const setCategory = (id: string, more: Partial<Category>) => set({ categories: g.categories.map((c) => (c.id === id ? { ...c, ...more } : c)) });
  const add = (...names: [string, number][]) => set({ categories: [...g.categories, ...names.map(([name, weight]) => ({ id: newId(), name, weight, items: [], dropLowest: 0, byPoints: false, extra: false }))] });
  if (!g.categories.length) return (
    <Empty icon="exam" title="How is this class graded?">
      <p>The syllabus usually has a table, like Homework 20%, Exams 50%. Add the syllabus and it fills this in for you.</p>
      <button class="strong" onClick={() => open.add({ view: "syllabus", course: course.id })}>Add the syllabus</button><button onClick={() => add(["Homework", 20], ["Midterms", 45], ["Final exam", 35])}>Set it up by hand</button></Empty>
  );
  return (
    <div class="book" style={colourOf(course)}>
      <div>
      <section class="standing">
        <Ring percent={now.percent} letter={now.letter} />
        <p>{now.percent === null ? <b>No scores yet</b> : <b>{sayPercent(now.percent)}%</b>}
          <span>{now.percent === null ? "Add a score below to see where you stand." : now.graded > 0.999 && !g.categories.some(hasLeft) ? "Final. Everything is graded." : `So far. ${Math.round((1 - now.graded) * 100)}% of the grade is still to come.`}</span></p>
      </section>
      <Need g={g} onTarget={(target) => set({ target })} />
      </div>
      <div>
      <section class="group"><h2>Scores</h2>
        <p class="grey">Open one to add what you got.</p>
        {Math.abs(total - 100) > 0.01 && <p class="notice"><span>These weights add up to {sayPercent(total)}, not 100. That's fine if your class uses points. If not, one is off or missing.</span></p>}
        {g.categories.map((c) => <CategoryBox key={c.id} c={c} onSet={(more) => setCategory(c.id, more)} onRemove={() => set({ categories: g.categories.filter((x) => x.id !== c.id) }, `Removed ${c.name}`)} />)}
        <p><button onClick={() => add(["New category", 0])}><Icon name="plus-bold" />Add a category</button></p>
      </section>
      <details class="plain"><summary>Letter grades</summary>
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
      <div class="ask">
        <h2>What do I need?</h2>
        <p class="sentence">To finish with <select aria-label="Goal" value={goal[0]} onChange={(e) => onTarget(e.currentTarget.value)}>{letters.map(([l]) => <option key={l}>{l}</option>)}</select> you need</p>
        <p class="answer"><b>{say(needs)}</b></p>
        <p class="sentence">on <select aria-label="Which part" value={on.id} onChange={(e) => setChosen(e.currentTarget.value)}>{open.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></p>
      </div>
      {empty.length > 0 && <p class="grey">{now === null ? `This assumes you score the same on ${empty.map((c) => c.name).join(" and ")}.` : `This assumes ${empty.map((c) => c.name).join(" and ")} go${empty.length > 1 || /s$/.test(empty[0].name) ? "" : "es"} like the rest so far, at ${sayPercent(now)}%.`}</p>}
      <div class="try"><label for="guess"><span>If I get <b>{guess}%</b> on {what}</span><span>I finish with <b>{end === null ? "–" : `${letterFor(end, g.scale)}, ${sayPercent(end)}%`}</b></span></label>
        <input id="guess" type="range" style={{ "--at": `${guess}%` }} min="0" max="100" value={guess} onInput={(e) => setGuess(e.currentTarget.valueAsNumber)} /></div>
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
      <summary><span class="words"><b>{c.name}</b><small>{c.extra ? "Extra credit, " : ""}{sayPercent(c.weight)}% of the grade, {graded ? plural(graded, "score") : "no scores yet"}</small></span><b>{percent === null ? "–" : `${sayPercent(percent)}%`}</b><Icon name="caret-down-bold" /></summary>
      <ul class="items">{c.items.map((i) => (
        <li key={i.id}><input type="text" aria-label="Name" value={i.name} onChange={(e) => setItem(i.id, { name: e.currentTarget.value.trim() || i.name })} />
          <NumberInput label={`Score for ${i.name}`} placeholder="–" value={i.score} onSet={(score) => setItem(i.id, { score })} /><span>out of</span><NumberInput label={`${i.name} is out of`} value={i.outOf} min={0.01} onSet={(n) => n && setItem(i.id, { outOf: n })} />
          <button class="round" aria-label={`Remove ${i.name}`} onClick={() => onSet({ items: c.items.filter((x) => x.id !== i.id) })}><Icon name="x-bold" /></button></li>))}
      </ul>
      <p><button class="strong" onClick={add}><Icon name="plus-bold" />Add a score</button></p>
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
