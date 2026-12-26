import assert from "node:assert/strict";
import { test } from "node:test";
import { rulesFrom, turnRule, type Rule } from "../src/drawnTables.js";
import { layOut, turnText, type PdfText } from "../src/pdfLayout.js";

/** A bit of text at a spot on the page. Letters are 5 wide and 10 high, and y counts up from the bottom. */
const word = (str: string, x: number, y: number): PdfText => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10 });
const flat = (y: number, from: number, to: number): Rule => ({ isFlat: true, at: y, from, to });
const upright = (x: number, from: number, to: number): Rule => ({ isFlat: false, at: x, from, to });
/** Every line of a table with these column and row edges. */
const grid = (xs: number[], ys: number[]): Rule[] => [...ys.map((y) => flat(y, xs[0], xs.at(-1)!)), ...xs.map((x) => upright(x, Math.min(...ys), Math.max(...ys)))];

test("text in a drawn table goes in the box it sits in, however it's lined up", () => {
  const page = [
    word("Date", 60, 690), word("Topic", 120, 690), word("Homework", 330, 690),
    word("Steady conduction through a plane wall", 110, 672), word("and a cylinder", 110, 660), word("HW 1", 340, 666), word("1/21", 60, 666),
    word("Fins", 110, 640), word("1/23", 60, 640),
  ];
  assert.equal(layOut([page], [grid([50, 100, 310, 400], [700, 682, 654, 630])]),
    "Date\tTopic\tHomework\n1/21\tSteady conduction through a plane wall and a cylinder\tHW 1\n1/23\tFins\t");
});

test("a week number or a date centred across several rows goes for all of them", () => {
  const rules = [flat(700, 50, 400), flat(680, 50, 400), flat(660, 150, 400), flat(640, 50, 400), ...[50, 100, 150, 400].map((x) => upright(x, 640, 700))];
  const page = [
    word("Week", 60, 688), word("Date", 110, 688), word("Work due", 160, 688),
    word("2", 70, 657), word("Jan 21", 110, 657), word("HW 1", 160, 667), word("Quiz 1", 160, 647),
  ];
  assert.equal(layOut([page], [rules]), "Week\tDate\tWork due\n2\tJan 21\tHW 1\n2\tJan 21\tQuiz 1");
});

test("two dates in one tall box each go with the row beside them", () => {
  const rules = [flat(700, 50, 400), flat(680, 50, 400), flat(660, 150, 400), flat(640, 50, 400), ...[50, 100, 150, 400].map((x) => upright(x, 640, 700))];
  const page = [
    word("Week", 60, 688), word("Date", 110, 688), word("Work due", 160, 688),
    word("#2", 70, 657), word("01/21", 110, 667), word("01/23", 110, 647), word("HW 1", 160, 667), word("Quiz 1", 160, 647),
  ];
  assert.equal(layOut([page], [rules]), "Week\tDate\tWork due\n#2\t01/21\tHW 1\n#2\t01/23\tQuiz 1");
});

test("a range written on two lines stays one range", () => {
  const rules = [flat(700, 50, 400), flat(680, 50, 400), flat(660, 150, 400), flat(640, 50, 400), ...[50, 100, 150, 400].map((x) => upright(x, 640, 700))];
  const page = [
    word("Week", 60, 688), word("Date", 110, 688), word("Lecture", 160, 688),
    word("#6", 70, 657), word("Feb 17 -", 104, 667), word("Feb 21", 104, 647), word("Exam 1", 160, 667), word("Solar cells", 160, 647),
  ];
  assert.equal(layOut([page], [rules]), "Week\tDate\tLecture\n#6\tFeb 17 - Feb 21\tExam 1\n#6\tFeb 17 - Feb 21\tSolar cells");
});

test("work in a box that spans several dates is only listed once", () => {
  const rules = [flat(700, 50, 400), flat(680, 50, 400), flat(660, 50, 150), flat(640, 50, 400), ...[50, 150, 400].map((x) => upright(x, 640, 700))];
  const page = [word("Date", 60, 688), word("Work due", 160, 688), word("Jan 21", 60, 667), word("Jan 23", 60, 647), word("Project proposal", 160, 657)];
  assert.equal(layOut([page], [rules]), "Date\tWork due\nJan 21\tProject proposal\nJan 23\t");
});

test("lines in a box that wrapped are one phrase, and ones that had room are separate things", () => {
  const page = [
    word("Date", 60, 690), word("Work due", 110, 690),
    word("1/21", 60, 672), word("HW 1", 110, 672), word("Quiz 2", 110, 660), word("Lab report on the free", 110, 648), word("vibration of a beam", 110, 636),
  ];
  assert.equal(layOut([page], [grid([50, 100, 230], [700, 682, 630])]), "Date\tWork due\n1/21\tHW 1; Quiz 2; Lab report on the free vibration of a beam");
});

test("rows with no line between them are split where each date is", () => {
  const page = [
    word("Date", 60, 690), word("Topic", 110, 690), word("Due", 260, 690),
    word("1/21", 60, 672), word("Stress", 110, 672), word("1/23", 60, 660), word("Strain", 110, 660), word("HW 1", 260, 660), word("1/26", 60, 648), word("Beams", 110, 648),
  ];
  assert.equal(layOut([page], [grid([50, 100, 250, 400], [700, 682, 640])]), "Date\tTopic\tDue\n1/21\tStress\t\n1/23\tStrain\tHW 1\n1/26\tBeams\t");
});

test("a table can be open at the sides or under its last row", () => {
  const page = [word("Date", 60, 690), word("Due", 160, 690), word("1/21", 60, 670), word("HW 1", 160, 670), word("1/28", 60, 650), word("HW 2", 160, 650)];
  const want = "Date\tDue\n1/21\tHW 1\n1/28\tHW 2";
  assert.equal(layOut([page], [[flat(700, 50, 300), flat(682, 50, 300), flat(662, 50, 300), flat(642, 50, 300), upright(150, 642, 700)]]), want);
  assert.equal(layOut([page], [[flat(700, 50, 300), flat(682, 50, 300), flat(662, 50, 300), ...[50, 150, 300].map((x) => upright(x, 642, 700))]]), want);
});

test("underlined words and a box around a paragraph aren't tables", () => {
  const page = [word("Late work", 60, 688), word("Homework is due on Fridays.", 60, 670)];
  assert.equal(layOut([page], [[flat(686, 60, 105)]]), layOut([page]));
  assert.equal(layOut([page], [grid([50, 400], [700, 660])]), layOut([page]));
});

test("an underlined word in a table doesn't cut its row in two", () => {
  const page = [word("Date", 60, 690), word("Due", 160, 690), word("1/21", 60, 672), word("HW 1", 160, 672), word("Quiz 1", 160, 660)];
  assert.equal(layOut([page], [[...grid([50, 150, 300], [700, 682, 654]), flat(670, 160, 180)]]), "Date\tDue\n1/21\tHW 1; Quiz 1");
});

test("a table that goes on to the next page keeps its columns, and the text around it stays in order", () => {
  const one = [word("Schedule", 60, 720), word("Date", 60, 690), word("Due", 160, 690), word("Mon", 60, 672), word("1/20", 90, 672), word("HW 1", 160, 672)];
  const two = [word("Wed", 60, 690), word("1/22", 90, 690), word("Quiz 1", 160, 690), word("See you in class.", 60, 640)];
  // The weekday and the date have a line between them, but one heading over both.
  const first = [flat(700, 50, 300), flat(682, 50, 300), flat(664, 50, 300), upright(50, 664, 700), upright(85, 664, 682), upright(150, 664, 700), upright(300, 664, 700)];
  assert.equal(layOut([one, two], [first, grid([50, 85, 150, 300], [700, 682])]), "Schedule\n\nDate\tDue\nMon 1/20\tHW 1\n\nWed 1/22\tQuiz 1\n\nSee you in class.");
});

test("a heading that spans two columns with headings of their own", () => {
  const rules = [flat(700, 50, 400), flat(682, 150, 400), flat(664, 50, 400), flat(646, 50, 400), upright(50, 646, 700), upright(150, 646, 700), upright(280, 646, 682), upright(400, 646, 700)];
  const page = [word("Topic", 60, 680), word("Homework", 220, 690), word("Assigned", 160, 672), word("Due", 290, 672), word("Beams", 60, 654), word("HW 1", 160, 654), word("1/28", 290, 654)];
  assert.equal(layOut([page], [rules]), "Topic\tHomework\t\nTopic\tAssigned\tDue\nBeams\tHW 1\t1/28");
});

test("lines come from thin filled boxes, stroked boxes and moved drawings", () => {
  const OPS = { save: 10, restore: 11, transform: 12, constructPath: 91, fill: 22, eoFill: 23, fillStroke: 24, eoFillStroke: 25, stroke: 20, closeStroke: 21, closeFillStroke: 26, closeEOFillStroke: 27, endPath: 28, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75 };
  const path = (x0: number, y0: number, x1: number, y1: number) => [Float32Array.of(0, x0, y0, 1, x1, y0, 1, x1, y1, 1, x0, y1, 4)];
  const drawing = (...ops: [number, unknown][]) => ({ fnArray: ops.map((o) => o[0]), argsArray: ops.map((o) => o[1]) as unknown[][] });
  assert.deepEqual(rulesFrom(drawing([OPS.constructPath, [OPS.eoFill, path(50, 700, 300, 700.5), null]]), OPS), [flat(700.25, 50, 300)]);
  assert.deepEqual(rulesFrom(drawing([OPS.save, null], [OPS.transform, [1, 0, 0, 1, 10, 20]], [OPS.constructPath, [OPS.fill, path(50, 600, 50.5, 700), null]], [OPS.restore, null], [OPS.constructPath, [OPS.fill, path(0, 0, 100, 1), null]]), OPS), [upright(60.25, 620, 720), flat(0.5, 0, 100)]);
  assert.deepEqual(rulesFrom(drawing([OPS.constructPath, [OPS.stroke, path(50, 600, 300, 700), null]]), OPS), [flat(600, 50, 300), upright(300, 600, 700), flat(700, 50, 300), upright(50, 600, 700)]);
  // A shaded box isn't a line, and neither is a path that's only used to crop.
  assert.deepEqual(rulesFrom(drawing([OPS.constructPath, [OPS.fill, path(50, 600, 300, 700), null]], [OPS.constructPath, [OPS.endPath, path(50, 700, 300, 700.5), null]]), OPS), []);
});

test("a page that's stored sideways is turned the right way up", () => {
  const page = [word("Date", 60, 690), word("Due", 160, 690), word("1/21", 60, 670), word("HW 1", 160, 670)], rules = grid([50, 150, 300], [700, 682, 660]);
  // The same page as a PDF stores it when it says "turn this by 90 degrees to look at it", and so on.
  const stored: Record<number, (x: number, y: number) => number[]> = { 90: (x, y) => [-y, x], 180: (x, y) => [-x, -y], 270: (x, y) => [y, -x] };
  for (const by of [90, 180, 270]) {
    const at = stored[by];
    const text = page.map((w) => ({ ...w, transform: [...at(10, 0), ...at(0, 10), ...at(w.transform[4], w.transform[5])] }));
    const lines = rules.map((r): Rule => {
      const [a, b] = r.isFlat ? [at(r.from, r.at), at(r.to, r.at)] : [at(r.at, r.from), at(r.at, r.to)], isFlat = a[1] === b[1], along = isFlat ? [a[0], b[0]] : [a[1], b[1]];
      return { isFlat, at: isFlat ? a[1] : a[0], from: Math.min(...along), to: Math.max(...along) };
    });
    assert.equal(layOut([text.map((t) => turnText(t, by))], [lines.map((l) => turnRule(l, by))]), "Date\tDue\n1/21\tHW 1", `turned by ${by}`);
  }
});
