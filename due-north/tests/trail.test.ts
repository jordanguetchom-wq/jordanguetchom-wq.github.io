import test from "node:test";
import assert from "node:assert/strict";
import { along, pathTo, skyAt } from "../src/trail.js";

const L: [number, number][] = [[0, 0], [10, 0], [10, 30]]; // 40 long

test("finds the spot a given part of the way along the trail", () => {
  assert.deepEqual([0, 0.125, 0.25, 0.5, 1].map((t) => along(L, t)), [[0, 0], [5, 0], [10, 0], [10, 10], [10, 30]]);
  assert.deepEqual([along(L, -1), along(L, 2)], [[0, 0], [10, 30]], "never off either end");
});

test("draws the trail as far as that spot", () => {
  assert.equal(pathTo(L, 0.125), "M0 0L5 0");
  assert.equal(pathTo(L, 0.5), "M0 0L10 0L10 10");
  assert.equal(pathTo(L, 1), "M0 0L10 0L10 30");
  assert.equal(pathTo(L, 0), "M0 0L0 0");
});

test("the sky follows the clock", () => {
  assert.deepEqual([0, 4, 5, 8, 9, 16, 17, 19, 20, 23].map(skyAt), ["night", "night", "morning", "morning", "day", "day", "evening", "evening", "night", "night"]);
});
