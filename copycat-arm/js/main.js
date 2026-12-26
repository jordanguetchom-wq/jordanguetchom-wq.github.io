import { JOINT_NAMES, LIMITS, clamp } from "./kinematics.js";
import { COUNT, SIZE, surfaceBelow, towerHeight } from "./blocks.js";
import { HandPilot } from "./pilot.js";
import { Robot } from "./robot.js";
import { Stage } from "./scene.js";
import { CameraError, HandTracker } from "./tracker.js";
const $ = (id) => document.getElementById(id);
const canvas = $("scene"), video = $("video"), overlay = $("skeleton");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const mouse = matchMedia("(hover: hover) and (pointer: fine)");
const inClaude = "claude" in window;
$("home").hidden = !location.hostname.endsWith("github.io"); // the way back, when it runs on the portfolio
function openStage() {
    try {
        return new Stage(canvas);
    }
    catch (e) {
        // No 3D graphics here. Say so, rather than leave an empty page with buttons that do nothing.
        $("status").textContent = "This browser can't draw 3D graphics, so the arm can't show up. Try another browser or device.";
        document.body.classList.add("flat");
        throw e;
    }
}
const robot = new Robot(), stage = openStage(), tracker = new HandTracker(video), pilot = new HandPilot();
let mode = "touch";
/** A message that stays up until the next thing the person does. */
let notice = "";
let fps = 0;
// --- The run: how high, how long ----------------------------------------------
const run = { time: 0, going: false, fair: true, done: false, camera: false };
/** Best times. The camera is a lot harder than tapping, so each has its own. */
let best = {};
try {
    best = JSON.parse(localStorage.getItem("copycat-best") ?? "{}") ?? {};
}
catch { /* private window: no best times then */ }
let hadBlock = false;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function keepScore(dt) {
    const tower = Math.max(1, towerHeight(robot.blocks));
    // The clock starts on the first grab that isn't the demo's.
    if (robot.held && !hadBlock && !demo && !run.going && !run.done) {
        run.going = true;
        run.fair = tower === 1;
    }
    hadBlock = !!robot.held;
    if (run.going) {
        run.time += dt;
        run.camera ||= mode === "camera";
    }
    if (run.going && tower === COUNT) {
        run.going = false;
        run.done = true;
        const kind = run.camera ? "camera" : "tap", before = best[kind], record = run.fair && (!before || run.time < before);
        if (record) {
            best[kind] = run.time;
            try {
                localStorage.setItem("copycat-best", JSON.stringify(best));
            }
            catch { /* same */ }
        }
        notice = !run.fair ? "All five stacked. Tap Reset to race the clock."
            : `All five in ${clock(run.time)}. ${record ? "That's your best yet." : `Your best is ${clock(before)}.`}`;
        if (mode === "touch")
            robot.bow();
        happy = 3;
    }
    return tower;
}
function reset() {
    robot.reset(!calm.matches);
    Object.assign(run, { time: 0, going: false, fair: true, done: false, camera: false });
    notice = "";
    demo = null;
}
// --- Opening move: the arm stacks one block by itself until someone takes over --
let demo = calm.matches ? null : { step: 0, wait: 0.9 };
function playDemo(dt) {
    if (!demo || !robot.idle || (demo.wait -= dt) > 0)
        return;
    if (demo.step === 0)
        robot.tap(robot.blocks[3], null);
    else if (demo.step === 1)
        robot.tap(robot.blocks[2], null);
    else {
        robot.hover(-0.3, 1.75);
        demo = null;
        return;
    }
    demo.step++;
    demo.wait = 0.15;
}
const takeOver = () => { demo = null; notice = ""; };
// --- Touch, mouse and keys ------------------------------------------------------
function toScene(e) {
    const box = canvas.getBoundingClientRect();
    return { nx: ((e.clientX - box.left) / box.width) * 2 - 1, ny: 1 - ((e.clientY - box.top) / box.height) * 2 };
}
let press = null;
canvas.addEventListener("pointerdown", (e) => {
    if (mode !== "touch" || press)
        return;
    canvas.setPointerCapture(e.pointerId);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, ...toScene(e), moved: false };
});
canvas.addEventListener("pointermove", (e) => {
    if (!press || e.pointerId !== press.id)
        return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 9)
        return;
    if (!press.moved) {
        press.moved = true;
        takeOver();
    }
    const { nx, ny } = toScene(e), to = stage.pick(nx, ny, 0), from = stage.pick(press.nx, press.ny, 0);
    if (!to || !from)
        return;
    // A mouse points at the spot. A finger would cover it, so there the arm moves by as much as the finger does.
    if (e.pointerType === "mouse")
        robot.hover(to.x, to.z);
    else {
        drag.x += to.x - from.x;
        drag.z += to.z - from.z;
        robot.hover(drag.x, drag.z);
    }
    press.nx = nx;
    press.ny = ny;
});
canvas.addEventListener("pointerup", (e) => {
    if (!press || e.pointerId !== press.id)
        return;
    const { nx, ny, moved } = press;
    press = null;
    if (moved)
        return;
    takeOver();
    const id = stage.blockUnder(nx, ny);
    robot.tap(id === null ? null : robot.blocks[id], stage.pick(nx, ny, 0));
});
canvas.addEventListener("pointercancel", () => { press = null; });
/** Where a finger has dragged the aim to. Between drags it follows the arm. */
const drag = { x: 0, z: 1.6 };
canvas.addEventListener("keydown", (e) => {
    if (mode !== "touch")
        return;
    const step = { ArrowLeft: [-0.09, 0], ArrowRight: [0.09, 0], ArrowUp: [0, -0.09], ArrowDown: [0, 0.09] }[e.key];
    if (step) {
        takeOver();
        drag.x = clamp(drag.x + step[0], -2.1, 2.1);
        drag.z = clamp(drag.z + step[1], -0.2, 2.1);
        robot.hover(drag.x, drag.z);
        keySteer = 0.4;
    }
    else if (e.key === " " || e.key === "Enter") {
        takeOver();
        robot.act();
    }
    else
        return;
    e.preventDefault();
});
let keySteer = 0;
$("grab").addEventListener("click", () => { takeOver(); robot.act(); });
$("reset").addEventListener("click", reset);
// --- Camera ---------------------------------------------------------------------
const problems = {
    blocked: inClaude
        ? "No camera here. It doesn't work inside the Claude app, so open this page in Safari or Chrome. If you just allowed it, tap again."
        : "The camera is blocked. Allow it for this site in your browser, then tap again.",
    missing: `No camera found.${inClaude ? " If this device has one, open this page in Safari or Chrome." : ""} You can still tap and drag.`,
    load: "The hand model didn't load. Check your connection and tap again.",
};
async function startCamera() {
    takeOver();
    robot.settle();
    askedAt = Date.now();
    mode = "loading";
    loading = "Waiting for the camera";
    try {
        await tracker.start(() => { $("preview").hidden = false; }, (done, total) => {
            loading = done < total ? `Loading, ${Math.round(done / 1e6)} of ${Math.round(total / 1e6)} MB.${mouse.matches ? "" : " Lean your phone against something."}` : "Almost ready";
        });
        pilot.restart();
        mode = "camera";
    }
    catch (e) {
        const kind = e instanceof CameraError ? e.kind : "load";
        if (kind === "cancelled")
            return;
        mode = "touch";
        notice = problems[kind];
    }
}
function stopCamera() {
    tracker.stop();
    mode = "touch";
    notice = "";
    robot.unfollow();
    robot.hover(robot.tip.x, robot.tip.z);
}
let loading = "", askedAt = -Infinity;
$("camera").addEventListener("click", () => { if (mode === "touch")
    void startCamera();
else
    stopCamera(); });
let lastFrame = 0;
function readCamera(now) {
    let hand;
    try {
        hand = tracker.read();
    }
    catch (e) {
        console.error(e);
        stopCamera();
        notice = problems.load;
        return;
    }
    if (hand === undefined)
        return;
    fps += (1000 / Math.max(1, now - lastFrame) - fps) * 0.08;
    lastFrame = now;
    const order = pilot.update(hand, video.videoWidth, video.videoHeight, now, !!robot.held);
    if (order)
        robot.follow(order);
    drawHand(hand?.points ?? null, !!order?.closed && !pilot.mustClose);
}
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20]];
/** The little skeleton over the camera picture, so you can see what the page sees. It turns orange when it reads as closed. */
function drawHand(points, closed) {
    const w = overlay.width = overlay.clientWidth * 2, h = overlay.height = overlay.clientHeight * 2, g = overlay.getContext("2d");
    if (!points)
        return;
    const at = (i) => [(1 - points[i].x) * w, points[i].y * h];
    g.lineCap = g.lineJoin = "round";
    // Dark edge under a light line, so it shows up on any background.
    for (const [colour, width] of [["#1f1512", 8], [closed ? "#ff6b35" : "#fff6f0", 4]]) {
        g.strokeStyle = colour;
        g.lineWidth = width;
        for (const bone of BONES) {
            g.beginPath();
            bone.forEach((i, n) => (n ? g.lineTo(...at(i)) : g.moveTo(...at(i))));
            g.stroke();
        }
    }
}
// --- Words on the page ------------------------------------------------------------
function statusLine() {
    if (mode === "loading")
        return loading;
    if (notice)
        return notice;
    if (mode === "camera") {
        if (pilot.phase === "searching")
            return "Show one open hand to the camera.";
        if (pilot.phase === "lost")
            return "Can't see your hand.";
        if (pilot.mustClose)
            return "Close your hand to take hold again.";
        return robot.held ? "Move over a block, then open your hand." : "Move left or right, then close your hand to grab.";
    }
    const tap = mouse.matches ? "Click" : "Tap";
    return robot.held ? `${tap} where it goes. Try to stack all five.` : `${tap} a block to pick it up, or drag to steer.`;
}
const text = (id, value) => { const el = $(id); if (el.textContent !== value)
    el.textContent = value; };
const LABELS = { yaw: "Base", shoulder: "Shoulder", elbow: "Elbow", wrist: "Wrist", roll: "Gripper" };
$("joints").append(...JOINT_NAMES.map((k) => {
    const row = document.createElement("li");
    row.innerHTML = `<span>${LABELS[k]}</span><i><b id="bar-${k}"></b></i><output id="deg-${k}"></output>`;
    return row;
}));
function readout() {
    for (const k of JOINT_NAMES) {
        const [lo, hi] = LIMITS[k], a = robot.driver.angle[k];
        $(`bar-${k}`).style.left = `${clamp((a - lo) / (hi - lo), 0, 1) * 100}%`;
        text(`deg-${k}`, `${Math.round((a * 180) / Math.PI)}°`.replace("-", "\u2212"));
    }
    const g = robot.goal, t = robot.tip, behind = Math.hypot(g.x - t.x, g.y - t.y, g.z - t.z) * (8 / SIZE); // a block is 8 cm wide
    text("behind", `${behind.toFixed(1)} cm`);
    text("tracking", mode === "camera" ? (pilot.phase === "searching" || pilot.phase === "lost" ? "No hand in view" : `21 points in ${tracker.cost.toFixed(0)} ms, ${fps.toFixed(0)} fps`) : "Camera is off");
}
let wordsDue = 0;
function words(dt, tower) {
    if ((wordsDue -= dt) > 0)
        return;
    wordsDue = 0.1;
    text("status", statusLine());
    text("tower", String(tower));
    text("time", clock(run.time));
    $("time").hidden = !run.fair || (!run.going && !run.done);
    text("grab", robot.held ? "Drop" : "Grab");
    $("grab").hidden = mode === "camera";
    text("camera", mode === "touch" ? "Use my camera" : mode === "loading" ? "Cancel" : "Stop camera");
    $("camera").classList.toggle("quiet", mode !== "touch");
    $("preview").hidden = !tracker.live;
    if (!$("panel").hidden)
        readout();
}
$("hood").addEventListener("click", () => showPanel($("panel").hidden));
$("close").addEventListener("click", () => { showPanel(false); $("hood").focus(); });
function showPanel(open) {
    $("panel").hidden = !open;
    $("hood").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("open", open);
    readout();
}
// --- Colours and size -------------------------------------------------------------
const DAY = { paper: "#ff6b35", body: "#fff4ec", ink: "#1f1512", block: "#1f3bff", lit: "#8ea0ff", line: "#fff4ec", night: false };
const NIGHT = { paper: "#3a140a", body: "#ffe6d8", ink: "#ff6b35", block: "#3f57ff", lit: "#aab7ff", line: "#ff8a5c", night: true };
const dark = matchMedia("(prefers-color-scheme: dark)");
function paint() {
    const theme = document.documentElement.dataset.theme;
    stage.colours((theme ? theme === "dark" : dark.matches) ? NIGHT : DAY);
}
dark.addEventListener("change", paint);
new MutationObserver(paint).observe(document.documentElement, { attributeFilter: ["data-theme"] });
paint();
function fit() {
    const c = canvas.getBoundingClientRect(), dock = $("dock").getBoundingClientRect(), words = $("status").getBoundingClientRect();
    const beside = dock.width > 0 && dock.right <= c.left + 1; // on a phone held sideways the buttons sit next to the picture
    const wide = c.width > 1000 && c.width > c.height * 1.5; // room for the arm next to the title
    stage.resize(c.width, c.height, beside ? 0 : wide ? 20 : words.bottom - c.top, beside ? 0 : dock.height ? c.bottom - dock.top : 0);
}
const sizes = new ResizeObserver(fit);
for (const id of ["scene", "dock", "status"])
    sizes.observe($(id));
// --- The loop -----------------------------------------------------------------------
const STEP = 1 / 120;
const mood = { blink: 0, squint: 0, time: 0 };
let happy = 0, nextBlink = 2.5, last = 0, owed = 0;
function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    if (mode === "camera")
        readCamera(now);
    playDemo(dt);
    for (owed += dt; owed >= STEP; owed -= STEP)
        robot.step(STEP);
    if (!press?.moved && (keySteer -= dt) < 0) {
        drag.x = robot.goal.x;
        drag.z = robot.goal.z;
    }
    const tower = keepScore(dt);
    if (!calm.matches) {
        mood.time += dt;
        if ((nextBlink -= dt) < -0.16)
            nextBlink = 1.5 + Math.random() * 3.5;
    }
    mood.blink = nextBlink < 0 ? Math.sin((-nextBlink / 0.16) * Math.PI) : 0;
    happy -= dt;
    mood.squint += ((robot.held || happy > 0 ? 1 : 0) - mood.squint) * Math.min(1, dt * 10);
    // The ring shows what is right under the gripper, which is hard to judge from the front.
    const spot = robot.goal;
    const { top } = surfaceBelow(robot.blocks, spot.x, spot.z, Infinity, robot.held?.id ?? null, 0.05);
    stage.draw(robot.driver.angle, robot.gap, robot.blocks, { x: spot.x, y: top, z: spot.z }, robot.target?.id ?? null, mood);
    words(dt, tower);
    requestAnimationFrame(frame);
}
function boot(saved) {
    const s = (saved ?? {});
    if (s.blocks?.length === COUNT) {
        s.blocks.forEach(([x, y, z, yaw], i) => Object.assign(robot.blocks[i], { x, y, z, yaw }));
        run.time = s.time ?? 0;
        run.fair = false;
        demo = null;
    }
    if (s.asked) {
        demo = null;
        notice = "Camera allowed? Tap Use my camera once more to start.";
    }
    fit();
    last = performance.now();
    requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ blocks: robot.blocks.map((b) => [b.x, b.y, b.z, b.yaw]), time: run.time, asked: Date.now() - askedAt < 30000 }));
if (hot?.ready)
    hot.ready(boot);
else
    boot(hot?.data);
