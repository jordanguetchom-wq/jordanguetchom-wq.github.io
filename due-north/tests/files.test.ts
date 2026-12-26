import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { docxText, htmlText, layOut, whatIs } from "../src/files.js";

/** A word on a PDF page: x from the left, y up from the bottom, 10pt type about 5pt per letter. */
const word = (str: string, x: number, y: number, size = 10) => ({ str, transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5, height: size });

test("words on one line are joined, and a wide gap starts a new column", () => {
  const page = [word("HW", 200, 700), word("1", 212.5, 700), word("9/14", 72, 700.4), word("due", 220, 700)];
  assert.equal(layOut([page]), "9/14\tHW 1 due");
});

test("a small raised 'th' stays on its line", () => {
  assert.equal(layOut([[word("January", 72, 700), word("22", 110, 700), word("nd", 120, 703.5, 6), word("at noon", 130, 700)]]), "January 22nd at noon");
});

test("a bigger gap between lines becomes a blank line", () => {
  const page = [word("First line", 72, 700), word("second line", 72, 688), word("third line", 72, 676), word("New part", 72, 650), word("goes on", 72, 638)];
  assert.equal(layOut([page]), "First line\nsecond line\nthird line\n\nNew part\ngoes on");
});

test("cells keep their column even when the one before is empty", () => {
  const page = [
    word("Date", 72, 700), word("Topic", 150, 700), word("HW Assigned", 300, 700), word("HW Due", 420, 700),
    word("1/20", 72, 688), word("Stress", 150, 688), word("3", 420, 688),
    word("1/27", 72, 676), word("Strain", 150, 676), word("4", 300, 676),
  ];
  assert.equal(layOut([page]), "Date\tTopic\tHW Assigned\tHW Due\n1/20\tStress\t\t3\n1/27\tStrain\t4\t");
});

test("wrapped cells are put back together, whichever line the date is on", () => {
  const page = [
    word("Date", 72, 700), word("Topic", 150, 700), word("Due", 300, 700),
    word("Stress in long", 150, 680), word("HW 2:", 300, 680), word("1/20", 72, 674), word("thin members", 150, 668), word("shear", 300, 668),
    word("1/27", 72, 648), word("Strain", 150, 648), word("Quiz 1", 300, 648),
  ];
  assert.equal(layOut([page]), "Date\tTopic\tDue\n\n1/20\tStress in long thin members\tHW 2: shear\n\n1/27\tStrain\tQuiz 1");
});

test("with no space between rows, a line without a date continues the row above", () => {
  const page = [
    word("Date", 72, 700), word("Topic", 150, 700), word("Due", 300, 700),
    word("1/20", 72, 688), word("Stress", 150, 688), word("HW 2 due", 300, 688), word("Quiz 1", 300, 676),
    word("1/27", 72, 664), word("Strain", 150, 664),
  ];
  assert.equal(layOut([page]), "Date\tTopic\tDue\n1/20\tStress\tHW 2 due Quiz 1\n1/27\tStrain\t");
});

test("centred headings: cells go by where the column really starts", () => {
  const page = [
    word("Dates", 118, 700), word("Topics", 260, 700), word("Due", 460, 700),
    word("Jan 11, 13,", 105, 680), word("Introduction to conduction and", 175, 680), word("HW 1 due", 420, 680), word("15", 105, 668), word("radiation", 175, 668), word("Fri 1/15", 420, 668),
    word("Apr 26,", 105, 640), word("Radiation; project talks Fri", 175, 640), word("Report due", 420, 640), word("28, 30", 105, 628), word("4/30", 175, 628), word("Fri 4/30", 420, 628),
  ];
  assert.equal(layOut([page]), "Dates\tTopics\tDue\n\nJan 11, 13, 15\tIntroduction to conduction and radiation\tHW 1 due Fri 1/15\n\nApr 26, 28, 30\tRadiation; project talks Fri 4/30\tReport due Fri 4/30");
});

test("the week number and its dates can sit on two lines of one cell", () => {
  const page = [
    word("Week", 72, 700), word("Topic", 170, 700), word("Due", 320, 700),
    word("Week 1", 72, 686), word("Intro", 170, 686), word("1/11 – 1/15", 72, 674),
    word("Week 2", 72, 662), word("Forces and", 170, 662), word("HW 1 due", 320, 662), word("1/18 – 1/22", 72, 650), word("moments", 170, 650), word("Thursday", 320, 650),
  ];
  assert.equal(layOut([page]), "Week\tTopic\tDue\nWeek 1 1/11 – 1/15\tIntro\t\nWeek 2 1/18 – 1/22\tForces and moments\tHW 1 due Thursday");
});

test("a table without dates in its headings still gets its wrapped cells joined", () => {
  const page = [
    word("Assessment", 72, 700), word("Weight", 170, 700), word("Details", 240, 700),
    word("Homework", 72, 686), word("25%", 170, 686), word("Six assignments, sent in", 240, 686), word("online. Due 1/26 and 2/9.", 240, 674),
    word("Case report", 72, 662), word("15%", 170, 662), word("Groups of three. Due", 240, 662), word("April 27 by 5 pm.", 240, 650),
  ];
  assert.equal(layOut([page]), "Assessment\tWeight\tDetails\nHomework\t25%\tSix assignments, sent in online. Due 1/26 and 2/9.\nCase report\t15%\tGroups of three. Due April 27 by 5 pm.");
});

test("a month grid keeps each note with its day", () => {
  const at = [72, 144, 216, 288, 360, 432, 504], days = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
  const page = [...days.map((d, i) => word(d, at[i], 700)), ...[1, 2, 3, 4, 5, 6].map((n, i) => word(String(n), at[i + 1], 680)), word("Lab 3 due", at[2], 666), word("HW 3 due", at[5], 666), ...[7, 8, 9, 10, 11, 12, 13].map((n, i) => word(String(n), at[i], 620)), word("Quiz 2", at[4], 606)];
  assert.equal(layOut([page]).split(/\n+/).slice(1).join("\n"), "\t1\t2 Lab 3 due\t3\t4\t5 HW 3 due\t6\n7\t8\t9\t10\t11 Quiz 2\t12\t13");
});

test("the weekday can sit on its own line above the date, or below it", () => {
  const heads = [word("Class", 72, 700), word("Date", 120, 700), word("Topic", 180, 700), word("Due", 320, 700)];
  const above = [...heads,
    word("1", 72, 689), word("Tue", 120, 689), word("Fluids", 180, 689), word("1/12", 120, 678), word("Ch. 1", 180, 678),
    word("2", 72, 667), word("Thu", 120, 667), word("Pressure", 180, 667), word("HW 1", 320, 667), word("1/14", 120, 656), word("Ch. 2", 180, 656),
    word("Tue", 120, 645), word("Final exam", 180, 645), word("5/4", 120, 634)];
  assert.equal(layOut([above]), "Class\tDate\tTopic\tDue\n1\tTue 1/12\tFluids Ch. 1\t\n2\tThu 1/14\tPressure Ch. 2\tHW 1\n\tTue 5/4\tFinal exam\t");
  const below = [...heads, word("1", 72, 689), word("1/12", 120, 689), word("Fluids", 180, 689), word("Tue", 120, 678), word("2", 72, 667), word("1/14", 120, 667), word("Pressure", 180, 667), word("HW 1", 320, 667), word("Thu", 120, 656)];
  assert.equal(layOut([below]), "Class\tDate\tTopic\tDue\n1\t1/12 Tue\tFluids\t\n2\t1/14 Thu\tPressure\tHW 1");
});

test("a table that runs onto the next page keeps its columns", () => {
  const one = [word("Date", 72, 700), word("Topic", 150, 700), word("Assigned", 300, 700), word("Due", 420, 700), word("1/20", 72, 688), word("Stress", 150, 688)];
  const two = [word("1/27", 72, 700), word("HW 2", 420, 700)];
  assert.equal(layOut([one, two]).split("\n").at(-1), "1/27\t\t\tHW 2");
});

/** The smallest zip file that will do. */
function zip(files: Record<string, string>): Uint8Array {
  const chunks: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), packed = deflateRawSync(data), n = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    chunks.push(head, n, packed); central.push(entry, n); at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...chunks, dir, end]));
}
const p = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const row = (...cells: string[]) => `<w:tr>${cells.map((c) => `<w:tc>${c}</w:tc>`).join("")}</w:tr>`;

test("reads a Word file, tables and all", async () => {
  const xml = `<w:document><w:body>${p("Statics &amp; Dynamics")}${p("")}<w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>Proposal due</w:t></w:r><w:r><w:t xml:space="preserve"> Feb 5</w:t></w:r></w:p>
    <w:tbl>${row(p("Date"), p("Topic"), p("Due"))}${row(p("1/20"), p("Stress"), p("HW 1") + p("Quiz 1"))}${row(p(""), p("Strain"), p(""))}</w:tbl></w:body></w:document>`;
  const text = await docxText(zip({ "[Content_Types].xml": "<x/>", "word/document.xml": xml }));
  assert.equal(text, "Statics & Dynamics\n\n• Proposal due Feb 5\n\nDate\tTopic\tDue\n1/20\tStress\tHW 1; Quiz 1\n\tStrain\t");
});

test("a zip that isn't a Word file gets a clear answer", async () => {
  await assert.rejects(docxText(zip({ "hello.txt": "hi" })), /Word/);
});

test("tells files apart by what's inside, not by name", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  assert.equal(whatIs(bytes("%PDF-1.7 ...")), "pdf");
  assert.equal(whatIs(zip({ a: "b" })), "docx");
  assert.equal(whatIs(bytes("\ufeffBEGIN:VCALENDAR\r\n")), "calendar");
  assert.equal(whatIs(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), "old word");
  assert.equal(whatIs(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), "picture");
  assert.equal(whatIs(bytes("<!doctype html><p>hi")), "html");
  assert.equal(whatIs(bytes("Homework 1 due Friday")), "text");
});

test("a saved web page turns into rows and cells", () => {
  assert.equal(htmlText("<style>p{}</style><p>Due&nbsp;dates</p><table><tr><td>HW 1</td><td>1/20</td></tr></table><script>x</script>"), "Due dates\nHW 1\t1/20");
});
