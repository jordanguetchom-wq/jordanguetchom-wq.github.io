// The first run: a welcome, then which classes, then where the due dates are. The phone app also asks about reminders.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { weekSoFar } from "../list.js";
import { sampleState } from "../sample.js";
import { addCourse, removeCourse } from "../state.js";
import type { From } from "../types.js";
import type { AddView } from "./add.js";
import type { Open } from "./app.js";
import type { IconName } from "./icons.js";
import { InstallTip } from "./install.js";
import { phone } from "./phone.js";
import { TurnOn } from "./reminders.js";
import { Icon, Tile, colourNumber, colourOf, plural } from "./parts.js";
import { Scene } from "./scene.js";
import { change, useApp } from "./store.js";

export function Welcome() {
  const { today } = useApp(), [sample] = useState(() => sampleState(today)), week = weekSoFar(sample.tasks, today);
  return (
    <div class="welcome">
      <Scene done={week.done} left={week.left} courses={sample.courses} tall><p class="over brand"><img src="icons/icon.svg" alt="" width="44" height="44" />Due North</p></Scene>
      <div class="hello">
        <h1>Every due date, in one place</h1>
        <p>Homework, quizzes, projects and exams from all your classes. It reads them out of Brightspace, your syllabi and your emails, then shows you what's next.</p>
        <InstallTip />
        <a class="button strong wide" href="#setup">Set up my classes</a>
        <button class="wide" onClick={() => change(() => sampleState(today))}>Look around first</button>
        <p class="small">No account needed. Everything {phone ? "is kept on this phone" : "stays on this device"}.</p>
      </div>
    </div>
  );
}

export function Setup({ open, id }: { open: Open; id: string | null }) {
  const step = id === "reminders" ? 3 : id === "dates" ? 2 : 1, [last] = useState(() => (phone?.reminders() === "ask" || step === 3 ? 3 : 2));
  return (
    <div class="setup">
      <header><a class="round" href={["#home", "#setup", "#setup/dates"][step - 1]} aria-label="Back"><Icon name="caret-left-bold" /></a><p class="steps" role="img" aria-label={`Step ${step} of ${last}`}>{Array.from({ length: last }, (_, i) => <i key={i} class={i < step ? "on" : ""} />)}</p></header>
      {step === 1 ? <YourClasses /> : step === 2 ? <YourDates open={open} next={last === 3 ? "#setup/reminders" : "#home"} /> : <TurnOn />}
    </div>
  );
}

function YourClasses() {
  const { state, today } = useApp(), [text, setText] = useState("");
  // "Thermo, Dynamics, Circuits" is three classes.
  const names = text.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean);
  const add = () => { if (names.length) { change((s) => names.reduce((all, n) => addCourse(all, n, today).state, s)); setText(""); } };
  return (
    <>
      <h1>What classes are you taking?</h1>
      <p>Whatever you call them is fine, like Thermo or ENGR 210.</p>
      <form class="pair" onSubmit={(e) => { e.preventDefault(); add(); }}><input type="text" aria-label="Class" placeholder={state.courses.length ? "Another class" : "Thermodynamics"} autocomplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} /><button class="strong" disabled={!names.length}>Add</button></form>
      <ul class="picked">{state.courses.map((c) => <li key={c.id} style={colourOf(c)}><b>{c.name}</b><button class="round" aria-label={`Remove ${c.name}`} onClick={() => change((s) => removeCourse(s, c.id, false))}><Icon name="x-bold" /></button></li>)}</ul>
      <footer><a class={`button wide${state.courses.length ? " strong" : ""}`} href="#setup/dates" onClick={add}>{state.courses.length || names.length ? "Next" : "Skip, Brightspace knows them"}</a></footer>
    </>
  );
}

function YourDates({ open, next }: { open: Open; next: string }) {
  const { state } = useApp(), count = state.tasks.length;
  return (
    <>
      <h1>Where are your due dates?</h1>
      <p>Start with whichever is easiest. You check everything before it's added, and you can add more any time.</p>
      <Sources open={open} />
      <footer><a class={`button wide${count ? " strong" : ""}`} href={next}>{!count ? "Skip for now" : next === "#home" ? `Done, show my ${plural(count, "due date")}` : "Next"}</a></footer>
    </>
  );
}

const CARDS: { from: From; view: AddView; icon: IconName; colour: number; title: string; about: string }[] = [
  { from: "brightspace", view: "brightspace", icon: "calendar-dots", colour: 1, title: "Brightspace", about: "One calendar file covers every class" },
  { from: "syllabus", view: "syllabus", icon: "file-text", colour: 0, title: "A syllabus", about: "PDF, Word or pasted text. It finds the dates" },
  { from: "email", view: "email", icon: "envelope-simple", colour: 4, title: "An email from a prof", about: "Paste it in and it finds the dates" },
  { from: "you", view: "menu", icon: "keyboard", colour: 2, title: "Type one in", about: "Like HW 4, Friday 5pm" },
];

/** The places due dates come from, as big buttons. A tick shows which ones are already in. */
export function Sources({ open, only }: { open: Open | ((view: AddView) => void); only?: From[] }) {
  const { state } = useApp();
  return (
    <ul class="sources">{CARDS.filter((c) => !only || only.includes(c.from)).map((c) => {
      const mine = state.sample ? [] : state.tasks.filter((t) => t.sources.some((s) => s.from === c.from)), classes = state.courses.filter((x) => mine.some((t) => t.course === x.id)).map((x) => x.short);
      return (
        <li key={c.from}><button style={colourNumber(c.colour)} onClick={() => (typeof open === "function" ? open(c.view) : open.add({ view: c.view }))}>
          <Tile icon={c.icon} /><span class="words"><b>{c.title}</b><small>{mine.length ? `${plural(mine.length, "date")} added${classes.length ? `, for ${classes.join(", ")}` : ""}` : c.about}</small></span><Icon name={mine.length ? "check-bold" : "caret-right-bold"} />
        </button></li>
      );
    })}</ul>
  );
}
