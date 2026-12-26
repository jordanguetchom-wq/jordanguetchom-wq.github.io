// The mountain at the top of the Home screen. The trail is this week: each dot is something due, in its
// class colour, and the orange marker climbs as they get done.
import { h } from "../../vendor/preact.js";
import { along, pathTo, skyAt } from "../trail.js";
import { colourOf } from "./parts.js";
// Everything is drawn 1200 wide and lined up on the right, so a phone sees the peak and a laptop sees the whole range.
const TRAIL = [[850, 264], [912, 252], [968, 253], [1024, 240], [1076, 224], [1038, 206], [1086, 188], [1054, 170], [1086, 152], [1088, 98]];
const TREES = [[1130, 292, 34], [1150, 297, 44], [1172, 292, 30], [1192, 298, 40], [846, 299, 20], [700, 292, 34], [722, 296, 44], [744, 293, 28], [420, 293, 36], [446, 297, 46], [468, 295, 30], [120, 294, 40], [146, 296, 30]];
const STARS = Array.from({ length: 60 }, (_, i) => [(i * 197) % 1200, ((i * 83) % 150) + 6, 0.6 + (i % 3) * 0.5]);
const tree = ([x, y, t]) => `M${x} ${y - t}l${t * 0.32} ${t * 0.52}h${-t * 0.14}l${t * 0.2} ${t * 0.34}h${-t * 0.76}l${t * 0.2} ${-t * 0.34}h${-t * 0.14}z`;
export function Scene({ done, left, courses, tall, children }) {
    const sky = skyAt(new Date().getHours()), stops = [...done, ...left], part = stops.length ? done.length / stops.length : 1, [x, y] = along(TRAIL, part);
    return (h("div", { class: `scene ${sky}${tall ? " tall" : ""}` },
        h("svg", { viewBox: tall ? "826 -160 374 470" : "0 0 1200 338", preserveAspectRatio: "xMaxYMax slice", "aria-hidden": "true" },
            h("defs", null,
                h("linearGradient", { id: "sky", x2: "0", y2: "1" },
                    h("stop", { class: "sky1" }),
                    h("stop", { class: "sky2", offset: ".5" }),
                    h("stop", { class: "sky3", offset: ".9" }))),
            h("path", { fill: "url(#sky)", d: tall ? "M0-160h1200v470H0z" : "M0 0h1200v300H0z" }),
            sky === "night" ? (h("g", { fill: "#fff" },
                STARS.map(([sx, sy, r], i) => h("circle", { key: i, cx: sx, cy: sy, r: r, opacity: 0.4 + (i % 4) * 0.15 })),
                h("path", { d: "M980 26l3 11 11 3-11 3-3 11-3-11-11-3 11-3z" }),
                h("path", { class: "sun", d: "M1160 112a25 25 0 1 0 15 42 21 21 0 0 1-15-42z" }))) : h("circle", { class: "sun", cx: "1156", cy: sky === "day" ? 122 : 146, r: sky === "day" ? 25 : 31 }),
            h("path", { class: "far", d: "M0 214l70-34 60 24 90-52 70 40 80-26 90 38 90-60 80 50 70-22 90 34 80-46 70 36 60-22 100 44 100-30v120H0z" }),
            h("path", { class: "mid", d: "M0 244l110-40 80 26 120-50 110 52 90-30 130 40 120-46 90 34 70-22 90 30 100-40 90 46v64H0z" }),
            h("path", { class: "lit", d: "M1088 92 1022 158 986 206 952 226 880 300h380L1194 214 1166 196 1138 150z" }),
            h("path", { class: "shade", d: "M1088 92v50l14 24-12 32 20 36-12 30 8 36h154L1194 214 1166 196 1138 150z" }),
            h("path", { class: "snow", d: "M1088 92 1042 138l16-3 8 13 11-9 11 15z" }),
            h("path", { class: "snow2", d: "M1088 92v62l12-15 9 10 9-13 20 14z" }),
            h("path", { class: "hill", d: "M0 268c120-30 220-26 330-8s210 14 320-6 190-20 290-4 180 20 260 6v60H0z" }),
            h("path", { class: "trail under", d: pathTo(TRAIL, 1) }),
            h("path", { class: "trail", d: pathTo(TRAIL, 1) }),
            h("path", { class: "trail walked", d: pathTo(TRAIL, part) }),
            stops.slice(0, -1).map((t, i) => {
                const [cx, cy] = along(TRAIL, (i + 1) / stops.length);
                return h("circle", { key: t.id, class: t.done ? "stop past" : "stop", style: colourOf(courses.find((c) => c.id === t.course)), cx: cx, cy: cy, r: t.done ? 4.5 : 6.5 });
            }),
            h("path", { class: "pole", d: "M1088 94V60" }),
            h("path", { class: "flag", d: "M1089 60l23 7.5-23 8z" }),
            h("g", { class: "you", style: { transform: `translate(${x}px, ${y}px)` } },
                h("circle", { r: "10.5" }),
                h("path", { d: "M0-5.6 4.2 4.2 0 2-4.2 4.2z" })),
            h("path", { class: "hill2", d: "M0 292c140-22 260-24 400-10s260 6 400-4 280-6 400 8v64H0z" }),
            h("path", { class: "trees", d: TREES.map(tree).join("") })),
        children));
}
