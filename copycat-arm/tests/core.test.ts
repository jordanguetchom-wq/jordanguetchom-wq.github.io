import test from "node:test";
import assert from "node:assert/strict";
import { ARM, JOINT_NAMES, LIMITS, REACH, ceilingAt, clampTarget, forward, inverse, nearestTurn } from "../src/kinematics.js";
import { JointDriver, MOTORS } from "../src/motion.js";
import { OneEuro } from "../src/filter.js";
import { gripOf, readHand } from "../src/handmap.js";
import { COUNT, SIZE, blockAt, freeSpot, freshBlocks, stepBlocks, surfaceBelow, towerHeight } from "../src/blocks.js";
import { Robot } from "../src/robot.js";
import { HandPilot } from "../src/pilot.js";
import { handAt, playByHand } from "./person.js";

let seed = 7;
const rand = (lo: number, hi: number) => { seed = (seed * 16807) % 2147483647; return lo + (hi - lo) * (seed / 2147483647); };

test("inverse then forward lands on the target, 20,000 random points", () => {
  let worst = 0;
  for (let i = 0; i < 20000; i++) {
    const t = clampTarget({ x: rand(-4, 4), y: rand(-1, 4), z: rand(-2, 4) });
    const { joints, reachable } = inverse(t, rand(-1.4, 1.4));
    assert.ok(reachable, `not reachable: ${JSON.stringify(t)}`);
    const { tip, pitch } = forward(joints);
    worst = Math.max(worst, Math.hypot(tip.x - t.x, tip.y - t.y, tip.z - t.z));
    assert.ok(Math.abs(pitch + Math.PI / 2) < 1e-9, "gripper is not vertical");
    for (const k of JOINT_NAMES) assert.ok(joints[k] >= LIMITS[k][0] && joints[k] <= LIMITS[k][1], `${k} past its limit`);
  }
  assert.ok(worst < 1e-9, `worst error ${worst}`);
});

test("the elbow and wrist never go under the table", () => {
  for (let i = 0; i < 20000; i++) {
    const f = forward(inverse(clampTarget({ x: rand(-4, 4), y: rand(-1, 4), z: rand(-2, 4) })).joints);
    assert.ok(f.elbow.y > 0.2 && f.wrist.y > 0.2, JSON.stringify(f));
  }
});

test("points far out of reach are pulled in, not sent to infinity", () => {
  const t = clampTarget({ x: 50, y: 50, z: 50 });
  assert.ok(Math.hypot(t.x, t.y + ARM.tool - ARM.shoulderHeight, t.z) <= ARM.upper + ARM.fore);
});

test("motors never break their speed or acceleration limits and settle on the goal", () => {
  const start = inverse(clampTarget({ x: -2, y: 0.2, z: 0.8 })).joints;
  const goal = inverse(clampTarget({ x: 2, y: 2, z: 1 }), 1).joints;
  const d = new JointDriver(start), dt = 1 / 60;
  let before = { ...d.speed };
  for (let i = 0; i < 240; i++) {
    d.step(goal, dt);
    for (const k of JOINT_NAMES) {
      assert.ok(Math.abs(d.speed[k]) <= MOTORS[k].maxSpeed + 1e-9);
      assert.ok(Math.abs(d.speed[k] - before[k]) <= MOTORS[k].maxAccel * dt + 1e-9);
    }
    before = { ...d.speed };
  }
  for (const k of JOINT_NAMES) assert.ok(Math.abs(d.angle[k] - goal[k]) < 1e-3, `${k} off by ${d.angle[k] - goal[k]}`);
});

test("motors overshoot by less than two degrees on a full swing", () => {
  const d = new JointDriver({ yaw: -1.5, shoulder: 1, elbow: -1.5, wrist: -1, roll: 0 });
  let peak = -9;
  for (let i = 0; i < 300; i++) { d.step({ yaw: 1.5, shoulder: 1, elbow: -1.5, wrist: -1, roll: 0 }, 1 / 60); peak = Math.max(peak, d.angle.yaw); }
  assert.ok(peak - 1.5 < 0.035, `overshoot ${peak - 1.5}`);
});

test("smoothing calms a shaky still hand but keeps up with a fast one", () => {
  const f = new OneEuro(); let lo = 9, hi = -9;
  for (let i = 0; i < 200; i++) { const v = f.next(rand(-0.05, 0.05), 1 / 30); if (i > 60) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  assert.ok(hi - lo < 0.06, `still jitter ${hi - lo}`);
  const g = new OneEuro(); let v = 0; const dt = 1 / 30;
  for (let i = 0; i < 60; i++) v = g.next(i * dt * 4, dt);
  assert.ok(59 * dt * 4 - v < 0.35, `lag ${59 * dt * 4 - v}`);
});

test("an open hand, a fist and a pinch are told apart, at any size", () => {
  for (const palm of [45, 90, 170]) {
    const grip = (open: number) => gripOf(readHand(handAt(240, 320, palm, open, 480, 640), 480, 640));
    assert.equal(grip(1).closed, false);
    assert.equal(grip(0.75).closed, false); // a relaxed hand still counts as open
    assert.equal(grip(0).closed, true);
    assert.equal(grip(0.1).closed, true);
  }
  const pinch = handAt(240, 320, 90, 1, 480, 640); // thumb on index, other fingers straight
  pinch.points[4] = { ...pinch.points[8] }; pinch.world[4] = { ...pinch.world[8] };
  assert.equal(gripOf(readHand(pinch, 480, 640)).closed, true);
});

test("a half closed hand keeps doing what it was doing", () => {
  const states = new Set<boolean | null>();
  for (let open = 0; open <= 1; open += 0.02) states.add(gripOf(readHand(handAt(240, 320, 90, open, 480, 640), 480, 640)).closed);
  assert.ok(states.has(null), "there is no neutral zone, so it would flicker");
});

const steer = (pilot: HandPilot, x: number, y: number, open: number, time: number, palm = 90, holding = false) => pilot.update(handAt(x, y, palm, open, 480, 640), 480, 640, time, holding);

test("every direction can be reached without the hand leaving the picture, wherever it starts", () => {
  for (const palm of [55, 90, 140]) for (const start of [60, 150, 240, 330, 420]) {
    const pilot = new HandPilot(); let t = 0, low = 9, high = -9;
    const at = (x: number) => { t += 33; const c = steer(pilot, x, 320, 1, t, palm); if (c) { low = Math.min(low, c.aim); high = Math.max(high, c.aim); } };
    for (let i = 0; i < 30; i++) at(start);
    const edge = 0.55 * palm;
    for (let i = 0; i <= 60; i++) at(start + (480 - edge - start) * (i / 60));
    for (let i = 0; i < 20; i++) at(480 - edge);
    for (let i = 0; i <= 90; i++) at(480 - edge - (480 - 2 * edge) * (i / 90));
    for (let i = 0; i < 20; i++) at(edge);
    assert.ok(low < -0.97 && high > 0.97, `palm ${palm} start ${start}: ${low.toFixed(2)} to ${high.toFixed(2)}`);
  }
});

test("it waits for an open hand before it starts, and one bad frame changes nothing", () => {
  const pilot = new HandPilot(); let t = 0;
  for (let i = 0; i < 20; i++) assert.equal(steer(pilot, 240, 320, 0, (t += 33)), null);
  for (let i = 0; i < 20; i++) steer(pilot, 240, 320, 1, (t += 33));
  assert.equal(pilot.phase, "tracking");
  assert.equal(steer(pilot, 240, 320, 0, (t += 33))!.closed, false);
  assert.equal(steer(pilot, 240, 320, 1, (t += 33))!.closed, false);
});

test("losing the hand while carrying a block doesn't drop it when the hand comes back", () => {
  const pilot = new HandPilot(); let t = 0;
  for (let i = 0; i < 10; i++) steer(pilot, 240, 320, 1, (t += 33));
  for (let i = 0; i < 10; i++) steer(pilot, 240, 320, 0, (t += 33));
  for (let i = 0; i < 40; i++) pilot.update(null, 480, 640, (t += 33), true);
  assert.equal(pilot.phase, "lost");
  for (let i = 0; i < 20; i++) assert.equal(steer(pilot, 100, 320, 1, (t += 33), 90, true)!.closed, true);
  assert.equal(pilot.mustClose, true);
  for (let i = 0; i < 10; i++) steer(pilot, 100, 320, 0, (t += 33), 90, true);
  for (let i = 0; i < 10; i++) steer(pilot, 100, 320, 1, (t += 33), 90, true);
  assert.equal(steer(pilot, 100, 320, 1, (t += 33), 90, true)!.closed, false);
});

test("coming back with an empty gripper just carries on", () => {
  const pilot = new HandPilot(); let t = 0;
  for (let i = 0; i < 10; i++) steer(pilot, 240, 320, 1, (t += 33));
  for (let i = 0; i < 10; i++) steer(pilot, 240, 320, 0, (t += 33));
  for (let i = 0; i < 40; i++) pilot.update(null, 480, 640, (t += 33), false);
  assert.equal(steer(pilot, 100, 320, 1, (t += 33))!.closed, false);
  assert.equal(pilot.mustClose, false);
});

test("a square block turns to the nearest quarter", () => {
  assert.ok(Math.abs(nearestTurn(0.1, Math.PI / 2 + 0.2, Math.PI / 2) - 0.2) < 1e-9);
  assert.ok(Math.abs(nearestTurn(0, 1.5, Math.PI / 2) - (1.5 - Math.PI / 2)) < 1e-9);
});

const settle = (b: ReturnType<typeof freshBlocks>, s = 3) => { for (let i = 0; i < s * 60; i++) stepBlocks(b, 1 / 60); };

test("blocks start still and stay put", () => {
  const b = freshBlocks(), was = b.map((q) => [q.x, q.y, q.z]);
  settle(b);
  b.forEach((q, i) => assert.ok(Math.hypot(q.x - was[i][0], q.y - was[i][1], q.z - was[i][2]) < 1e-6));
  assert.equal(towerHeight(b), 1);
});

test("five centred blocks make a tower of five", () => {
  const b = freshBlocks();
  b.forEach((q, i) => { q.x = 0.03 * (i % 2); q.z = 1.5; q.y = SIZE / 2 + i * (SIZE + 0.05); });
  settle(b);
  assert.equal(towerHeight(b), 5);
});

test("a block hanging more than half over the edge slides off", () => {
  const b = freshBlocks().slice(0, 2);
  Object.assign(b[0], { x: 0, z: 1.5, yaw: 0 }); Object.assign(b[1], { x: SIZE * 0.6, z: 1.5, y: SIZE * 1.6, yaw: 0 });
  settle(b);
  assert.equal(towerHeight(b), 1);
  assert.ok(Math.abs(b[1].y - SIZE / 2) < 1e-6);
});

test("pulling out the bottom block drops the rest", () => {
  const b = freshBlocks().slice(0, 3);
  b.forEach((q, i) => { q.x = 0; q.z = 1.5; q.yaw = 0; q.y = SIZE / 2 + i * SIZE; });
  settle(b, 1); assert.equal(towerHeight(b), 3);
  b[0].held = true; b[0].y = 2; settle(b, 2);
  assert.equal(towerHeight(b), 2);
});

test("blocks pushed together never end up inside each other", () => {
  for (let i = 0; i < 300; i++) {
    const b = freshBlocks().slice(0, 2);
    Object.assign(b[0], { x: 0, z: 1.5, yaw: rand(-0.8, 0.8) });
    Object.assign(b[1], { x: rand(-0.35, 0.35), z: 1.5 + rand(-0.35, 0.35), yaw: rand(-0.8, 0.8) });
    settle(b, 1);
    // Try a grid of points in one block and check that none is inside the other.
    for (let p = -0.19; p < 0.2; p += 0.095) for (let q = -0.19; q < 0.2; q += 0.095) {
      const c = Math.cos(b[1].yaw), s = Math.sin(b[1].yaw), x = b[1].x + p * c + q * s, z = b[1].z - p * s + q * c;
      const dx = x - b[0].x, dz = z - b[0].z, c0 = Math.cos(b[0].yaw), s0 = Math.sin(b[0].yaw);
      assert.ok(Math.max(Math.abs(dx * c0 - dz * s0), Math.abs(dx * s0 + dz * c0)) > SIZE / 2 - 0.02, `overlap in run ${i}`);
    }
  }
});

test("the gripper finds the block it is over and nothing else", () => {
  const b = freshBlocks();
  assert.equal(blockAt(b, b[2].x + 0.05, SIZE / 2, b[2].z)?.id, 2);
  assert.equal(blockAt(b, 0.45, SIZE / 2, 1.0), null);
  assert.equal(surfaceBelow(b, b[2].x, b[2].z, 9, null).top, SIZE);
});

// --- The whole robot, played by the test itself -------------------------------

const DT = 1 / 120;

/** Runs the robot and checks, on every step, that it never breaks its own rules. */
function run(bot: Robot, seconds: number, each?: (t: number) => void) {
  const before = { ...bot.driver.speed };
  for (let t = 0; t < seconds; t += DT) {
    each?.(t);
    bot.step(DT);
    for (const k of JOINT_NAMES) {
      const a = bot.driver.angle[k], v = bot.driver.speed[k];
      assert.ok(Number.isFinite(a) && a >= LIMITS[k][0] - 1e-9 && a <= LIMITS[k][1] + 1e-9, `${k} at ${a}`);
      assert.ok(Math.abs(v) <= MOTORS[k].maxSpeed + 1e-9, `${k} too fast`);
      assert.ok(Math.abs(v - before[k]) <= MOTORS[k].maxAccel * DT + 1e-9, `${k} jerked`);
      before[k] = v;
    }
    assert.ok(bot.tip.y > 0.03, `gripper hit the table at ${bot.tip.y}`);
  }
}

const holding = (bot: Robot) => bot.held?.id ?? null;
const untilIdle = (bot: Robot, limit = 12) => { let t = 0; run(bot, DT); while (!bot.idle && t < limit) { run(bot, 0.05); t += 0.05; } assert.ok(bot.idle, "robot got stuck"); return t; };

test("a tower can reach full height anywhere a block can stand", () => {
  assert.ok(ceilingAt(REACH.rMax) > (COUNT - 0.5) * SIZE + 0.2);
});

for (const base of [0, 1, 2, 3, 4]) test(`taps build a full tower on block ${base + 1}`, () => {
  const bot = new Robot(); let time = 0;
  for (let i = 0; i < COUNT; i++) {
    if (i === base) continue;
    bot.tap(bot.blocks[i], null); time += untilIdle(bot);
    assert.equal(bot.held?.id, i, `did not pick up block ${i + 1}`);
    bot.tap(bot.blocks[base], null); time += untilIdle(bot);
    assert.equal(bot.held, null);
  }
  run(bot, 0.6);
  assert.equal(towerHeight(bot.blocks), COUNT, JSON.stringify(bot.blocks.map((b) => [b.x, b.y, b.z].map((v) => +v.toFixed(2)))));
  assert.ok(time < 40, `took ${time.toFixed(1)} s`);
});

test("a second tap while the arm is busy is remembered, not lost", () => {
  const bot = new Robot();
  bot.tap(bot.blocks[1], null); run(bot, 1.0);
  while (!bot.held) run(bot, 0.02);
  bot.tap(bot.blocks[3], null); // still lifting
  untilIdle(bot);
  run(bot, 0.5);
  assert.equal(towerHeight(bot.blocks), 2);
});

test("tapping the bottom of a tower takes the top block", () => {
  const bot = new Robot();
  bot.tap(bot.blocks[0], null); untilIdle(bot); bot.tap(bot.blocks[2], null); untilIdle(bot); run(bot, 0.4);
  assert.equal(towerHeight(bot.blocks), 2);
  bot.tap(bot.blocks[2], null); untilIdle(bot);
  assert.equal(bot.held?.id, 0);
});

test("asking for a block that gets covered in the meantime takes the one on top", () => {
  const bot = new Robot();
  bot.tap(bot.blocks[0], null); untilIdle(bot);
  bot.tap(bot.blocks[2], null); while (holding(bot) !== null) run(bot, 0.02);
  bot.tap(bot.blocks[2], null); untilIdle(bot);
  assert.equal(holding(bot), 0);
});

test("a block put down next to a tower doesn't touch it", () => {
  const bot = new Robot();
  bot.tap(bot.blocks[0], null); untilIdle(bot);
  bot.tap(null, { x: bot.blocks[2].x + 0.44, z: bot.blocks[2].z }); untilIdle(bot); run(bot, 0.4);
  const [a, b] = [bot.blocks[0], bot.blocks[2]];
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > SIZE * 1.3);
  assert.equal(towerHeight(bot.blocks), 1);
});

test("a free spot on the table is always one the arm can reach", () => {
  for (let i = 0; i < 3000; i++) {
    const b = freshBlocks(); for (const q of b) { const yaw = rand(-1.6, 1.6), r = rand(1, 2); q.x = r * Math.sin(yaw); q.z = r * Math.cos(yaw); }
    const p = freeSpot(b.slice(1), rand(-3, 3), rand(-1, 3)), c = clampTarget({ ...p, y: SIZE / 2 });
    assert.ok(Math.hypot(c.x - p.x, c.z - p.z) < 1e-6, JSON.stringify(p));
  }
});

for (const start of [7, 99, 12345]) test(`random taps and drags for ten minutes never jam it or break a limit (${start})`, () => {
  seed = start;
  const bot = new Robot(); let wait = 0;
  run(bot, 600, () => {
    if ((wait -= DT) > 0) return;
    wait = rand(0.05, 2.5);
    const spot = { x: rand(-3, 3), z: rand(-1, 3) }, what = rand(0, 1);
    if (what < 0.5) bot.tap(bot.blocks[Math.floor(rand(0, COUNT - 0.001))], null);
    else if (what < 0.7) bot.tap(null, spot);
    else if (what < 0.9) bot.hover(spot.x, spot.z);
    else if (what < 0.95) bot.act();
    else bot.bow();
  });
  untilIdle(bot, 20); // it can still finish what it was doing
  assert.ok(bot.blocks.every((b) => [b.x, b.y, b.z, b.yaw].every(Number.isFinite)));
});

const order = (aim: number, closed: boolean) => ({ aim, from: aim, lift: 0, turn: 0, open: closed ? 0 : 1, closed });

test("close to pick up what it points at, open to put it where it points", () => {
  const bot = new Robot(), aimAt = (i: number) => Math.atan2(bot.blocks[i].x, bot.blocks[i].z) / 1.08;
  bot.follow(order(aimAt(1), false)); run(bot, 1); assert.equal(bot.target?.id, 1);
  bot.follow(order(aimAt(1), true)); untilIdle(bot); assert.equal(holding(bot), 1);
  bot.follow(order(aimAt(3), true)); run(bot, 1);
  bot.follow(order(aimAt(3), false)); untilIdle(bot); run(bot, 0.3);
  assert.equal(holding(bot), null); assert.equal(towerHeight(bot.blocks), 2);
});

test("opening the hand on the way down calls the grab off", () => {
  const bot = new Robot();
  bot.follow(order(0, false)); run(bot, 0.6);
  bot.follow(order(0, true)); run(bot, 0.12);
  bot.follow(order(0, false)); run(bot, 1);
  assert.equal(holding(bot), null); assert.equal(bot.idle, true); assert.equal(towerHeight(bot.blocks), 1);
});

test("switching to the camera in the middle of a move leaves the gripper empty", () => {
  for (let wait = 0; wait < 2.4; wait += 0.1) {
    const bot = new Robot();
    bot.tap(bot.blocks[3], null); run(bot, wait + DT);
    bot.settle(); untilIdle(bot);
    assert.equal(holding(bot), null, `after ${wait.toFixed(1)} s`);
  }
});

test("a clumsy person can stack all five by hand", () => {
  const games = Array.from({ length: 200 }, (_, i) => playByHand(i + 1)), full = games.filter((g) => g.stacked === COUNT);
  const times = full.map((g) => g.time).sort((a, b) => a - b), wrong = games.reduce((n, g) => n + g.wrong, 0);
  console.log(`# clumsy person: ${full.length} of 200 games finished, typical ${times[times.length >> 1]?.toFixed(0)} s, slowest ${times.at(-1)?.toFixed(0)} s, wrong grabs ${wrong}`);
  assert.ok(full.length >= 196, `only ${full.length} of 200`);
  assert.ok(times[times.length >> 1] < 35);
});

test("random hand movement for ten minutes never breaks a limit or jams", () => {
  const bot = new Robot(), pilot = new HandPilot(); let clock = 0, frame = 0, want = { x: 240, y: 320, open: 1, gone: false };
  run(bot, 600, () => {
    clock += DT;
    if (frame % 70 === 0) want = { x: rand(0, 480), y: rand(0, 640), open: rand(0, 1) < 0.5 ? 0 : 1, gone: rand(0, 1) < 0.1 };
    if (++frame % 4) return;
    const c = pilot.update(want.gone ? null : handAt(want.x, want.y, 90, want.open, 480, 640, () => rand(-4, 4)), 480, 640, clock * 1000, !!bot.held);
    if (c) bot.follow(c);
  });
  untilIdle(bot, 20);
});
