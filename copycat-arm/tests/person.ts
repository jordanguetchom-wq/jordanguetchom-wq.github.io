// A pretend person playing by camera, and not a good one. They react late, shake, overshoot,
// hold the phone at odd distances, and the hand tracker drops out or misreads them now and then.

import type { Hand } from "../src/handmap.js";
import { HandPilot } from "../src/pilot.js";
import { Robot } from "../src/robot.js";
import { COUNT, stackTop, towerHeight } from "../src/blocks.js";

export function random(seed: number) {
  let s = seed;
  const u = (lo = 0, hi = 1) => { s = (s * 16807) % 2147483647; return lo + (hi - lo) * (s / 2147483647); };
  return { u, n: (size = 1) => size * Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u()) };
}

/** Landmarks for a hand at (x, y) in a mirrored picture. `open` runs from 0, a fist, to 1, fingers spread. */
export function handAt(x: number, y: number, palm: number, open: number, w: number, h: number, noise = () => 0): Hand {
  const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const put = (i: number, px: number, py: number) => { world[i] = { x: px * 0.09, y: py * 0.09, z: 0 }; };
  const knuckles: [number, number, number][] = [[5, -0.3, -0.18], [9, 0, -0.2], [13, 0.12, -0.2], [17, 0.3, -0.16]];
  put(0, 0, 0.8);
  const curl = 0.85 + open;
  for (const [i, kx, ky] of knuckles) { put(i, kx, ky); put(i + 3, kx * curl, 0.8 + (ky - 0.8) * curl); }
  put(4, -0.3 * curl - (0.3 + 0.6 * open), 0.8 - 0.98 * curl);
  const mid = { x: -0.12 / 5 + 0.048, y: 0.06 / 5 }; // where the palm centre ends up, so (x, y) is the palm
  const points = world.map((p) => ({ x: 1 - (x + (p.x / 0.09 - mid.x) * palm + noise()) / w, y: (y + (p.y / 0.09 - mid.y) * palm + noise()) / h }));
  return { points, world: world.map((p) => ({ x: p.x + noise() * 0.0006, y: p.y + noise() * 0.0006, z: p.z + noise() * 0.0012 })) };
}

export interface Game { stacked: number; time: number; wrong: number; dropped: number; blind: number }

/** Plays one whole game and reports how it went. */
export function playByHand(seed: number, limit = 90, each?: (bot: Robot) => void): Game {
  const R = random(seed * 7919 + 13), bot = new Robot(), pilot = new HandPilot(), DT = 1 / 120;
  const portrait = R.u() < 0.7, w = portrait ? 480 : 640, h = portrait ? 640 : 480;
  const palm = R.u(58, 128), late = R.u(0.2, 0.4), base = Math.floor(R.u(0, COUNT - 0.01));
  const hand = { x: R.u(0.15, 0.85) * w, y: R.u(0.3, 0.7) * h, open: 1 };
  const game: Game = { stacked: 1, time: limit, wrong: 0, dropped: 0, blind: 0 };
  const seen: { yaw: number; lit: number | null }[] = [];
  let move: { x: number; y: number; toX: number; toY: number; start: number; time: number } | null = null;
  let goal: number | null = null, want = 1, since = -1, look = 0, away = 0, before: number | null = null, clock = 0;

  for (let i = 0; clock < limit; i++, clock += DT) {
    seen.push({ yaw: Math.atan2(bot.tip.x, bot.tip.z), lit: bot.target?.id ?? null });
    if (i % 4 === 0) { // the camera takes 30 pictures a second
      if (away <= 0 && R.u() < 0.004) away = R.u(0.1, 0.5); // blur, bad light, a sleeve
      away -= 4 * DT;
      const cut = hand.x < 0.45 * palm || hand.x > w - 0.45 * palm || hand.y < 0.8 * palm || hand.y > h - 0.8 * palm;
      const gone = away > 0 || cut || R.u() < 0.02;
      if (gone) game.blind += 4 * DT;
      // Closing the hand also moves it and makes it look smaller. One frame in fifty is misread completely.
      const open = R.u() < 0.02 ? 1 - hand.open : hand.open, shut = 1 - hand.open;
      const order = pilot.update(gone ? null : handAt(hand.x + 0.14 * palm * shut, hand.y + 0.12 * palm * shut, palm * (1 - 0.14 * shut), open, w, h, () => R.n(1.3)), w, h, clock * 1000, !!bot.held);
      if (order) bot.follow(order);
    }
    bot.step(DT);
    each?.(bot);

    if (bot.held && before === null && bot.held.id !== goal) game.wrong++;
    if (!bot.held && before !== null && !bot.blocks.some((b) => b.id === before && b.y > 0.3)) game.dropped++;
    if ((bot.held?.id ?? null) !== before) { before = bot.held?.id ?? null; goal = null; look = Math.max(look, clock + late); }
    if (towerHeight(bot.blocks) === COUNT) { game.time = clock; break; }

    // The hand itself: smooth reaches, never perfectly still.
    hand.x += R.n(0.1); hand.y += R.n(0.1);
    if (move) {
      const t = Math.min(1, (clock - move.start) / move.time), ease = t * t * (3 - 2 * t);
      hand.x = move.x + (move.toX - move.x) * ease; hand.y = move.y + (move.toY - move.y) * ease;
      if (t === 1) { move = null; look = clock + late; } // now wait to see where that got them
    }
    hand.open += Math.max(-DT / 0.2, Math.min(DT / 0.2, want * R.u(0.85, 1) + 0.03 - hand.open));
    if (move || clock < look || pilot.phase !== "tracking") continue;

    // Look, decide, act. Everything they see is a moment old.
    const view = seen[Math.max(0, seen.length - 1 - Math.round(late * 0.6 / DT))], tower = bot.blocks[base];
    if (pilot.mustClose && want === 1 && bot.held) { want = 0; since = clock; look = clock + 0.5; continue; }
    if (goal === null || !bot.held === (goal === base)) {
      const loose = bot.blocks.filter((b) => b.id !== base && b.y < 0.3 && Math.hypot(b.x - tower.x, b.z - tower.z) > 0.2);
      goal = bot.held ? base : loose[Math.floor(R.u(0, loose.length - 0.001))]?.id ?? null;
      if (goal === null) continue;
    }
    const aimAt = bot.blocks[goal], off = Math.atan2(aimAt.x, aimAt.z) - view.yaw, lit = view.lit === stackTop(bot.blocks, aimAt).id;
    if (lit && Math.abs(off) < 0.14) {
      // The right block lights up: close the hand, or open it if they are carrying one.
      const next = bot.held ? 1 : 0;
      if (want !== next) { want = next; since = clock; look = clock + 0.35; }
      else if (clock - since > 1.8) { want = 1 - next; since = clock; look = clock + 0.4; } // nothing happened: undo and try again
    } else {
      // Reach for it, up to a third too far or too short, at whatever height is comfortable.
      const reach = Math.min(1.25 * palm, w / 2 - 0.65 * palm), toX = hand.x + (off / 1.08) * reach * (1 + R.n(0.15)) + R.n(0.05 * palm);
      const d = Math.abs(toX - hand.x) / palm;
      move = { x: hand.x, y: hand.y, start: clock, time: 0.18 + 0.2 * Math.min(2, d), toX: Math.max(0.5 * palm, Math.min(w - 0.5 * palm, toX)), toY: Math.max(0.9 * palm, Math.min(h - 0.9 * palm, hand.y + R.n(0.25 * palm))) };
    }
  }
  game.stacked = towerHeight(bot.blocks);
  return game;
}
