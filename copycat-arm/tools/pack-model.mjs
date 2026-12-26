// Turns Google's hand_landmarker.task into files that any static host will serve.
//
// The .task file is a plain, uncompressed container around two neural networks. Some hosts
// refuse container files, so this stores each network as base64 text, plus a small JSON file
// that says how to put the original back together, byte for byte.
//
//   node tools/pack-model.mjs hand_landmarker.task vendor

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [source, folder] = process.argv.slice(2);
const task = readFileSync(source), pieces = [];
let from = 0, at = 0;

const small = (end) => { if (end > from) pieces.push({ base64: task.subarray(from, end).toString("base64") }); };

for (;;) {
  // Each stored file starts with this mark. A few padding bytes may come before it.
  at = task.indexOf("PK\x03\x04", at, "latin1");
  if (at < 0 || at > from + 64) break;
  const method = task.readUInt16LE(at + 8), size = task.readUInt32LE(at + 18), nameLength = task.readUInt16LE(at + 26), extra = task.readUInt16LE(at + 28);
  if (method !== 0) throw new Error("expected an uncompressed file");
  const name = task.toString("utf8", at + 30, at + 30 + nameLength).replace(/\.tflite$/, ".txt"), start = at + 30 + nameLength + extra;
  small(start);
  const text = task.subarray(start, start + size).toString("base64");
  writeFileSync(join(folder, name), text);
  pieces.push({ file: name, length: text.length });
  from = at = start + size;
}
small(task.length);
if (pieces.length !== 5) throw new Error("expected two networks inside");

const sha256 = createHash("sha256").update(task).digest("hex");
writeFileSync(join(folder, "hand_landmarker.json"), JSON.stringify({ size: task.length, sha256, pieces }, null, 1) + "\n");
console.log(`${task.length} bytes, sha256 ${sha256}`);
