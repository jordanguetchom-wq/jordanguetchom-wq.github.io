import { test } from "node:test";
import assert from "node:assert/strict";
import { pickClass } from "../src/sameClass.js";

/** Which of my classes a name in a file belongs to. */
const pick = (found: string, ...mine: string[]) => pickClass(found, mine.map((name) => ({ id: name, name, short: name, labels: [] })))?.id ?? null;

test("what you call a class and its full name are the same class", () => {
  for (const [mine, full] of [
    ["Thermo", "ME 3310-01 Thermodynamics Spring 2027"],
    ["Heat Transfer", "ME 4420 Heat Transfer"],
    ["Calc 3", "MATH 265 Calculus III"],
    ["Diff Eq", "MATH 2420 Differential Equations"],
    ["Physics", "PHYS 232-002 Physics II"],
    ["Physics", "PHYS 101"],
    ["Stats", "STAT 301 Statistics for Engineers"],
    ["Fluids", "ME 3360 Fluid Mechanics"],
    ["Machine Design", "Design of Machine Elements"],
    ["Intro to Psych", "PSYC 101 Introduction to Psychology"],
    ["CS", "CS 150 Programming"],
    ["ENGR 210", "ENGR 210-03 Statics Fall 2026"],
    ["engr210 statics", "ENGR-210 Statics"],
    ["Thermodynamics and Heat Transfer", "ME 3310 Thermodynamics"],
  ]) assert.equal(pick(full, mine), mine, `${mine} is ${full}`);
});

test("classes that only look alike stay apart", () => {
  for (const [mine, full] of [
    ["Physics II", "PHYS 233 Physics Lab"],
    ["Physics Lab", "PHYS 232 Physics II"],
    ["PHYS 232 Physics II", "PHYS 233 Physics Lab"],
    ["Calc 2", "MATH 265 Calculus III"],
    ["Stats", "ENGR 210 Statics"],
    ["Dynamics", "ME 3310 Thermodynamics"],
    ["Mechanics of Materials", "ME 3360 Fluid Mechanics"],
    ["ME 3310 Thermodynamics", "ME 3320 Thermodynamics"],
    ["Thermo", "ME 3310"],
    ["History", ""],
  ]) assert.equal(pick(full, mine), null, `${mine} isn't ${full}`);
});

test("the closest name wins", () => {
  assert.equal(pick("PHYS 233 Physics Lab", "Physics", "Physics Lab"), "Physics Lab");
  assert.equal(pick("ENGR 210 Statics", "Stats", "Statics"), "Statics");
  assert.equal(pick("MATH 265 Calculus III", "Calculus", "Calc 3"), "Calc 3");
  assert.equal(pick("ME 3360 Fluid Mechanics", "Mechanics of Materials", "Fluid Mechanics"), "Fluid Mechanics");
});

test("a class is also known by every name a file has given it", () => {
  const mine = [{ id: "t", name: "Thermo", short: "Thermo", labels: ["ME 3310-01 Thermodynamics Spring 2027"] }];
  assert.equal(pickClass("ME 3310", mine)?.id, "t");
  assert.equal(pickClass("ME 3310-02 Special Topics", mine)?.id, "t");
  assert.equal(pickClass("ME 3320 Thermodynamics Lab", mine), null, "it has a code of its own now");
});
