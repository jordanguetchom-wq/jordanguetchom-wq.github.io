// Writes the list of the app's files into sw.js, with a version made from what's in them. Runs at the end of every build.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("..", import.meta.url), files = ["./"];
for (const folder of ["js", "vendor", "fonts", "icons"]) {
  for (const f of await readdir(new URL(folder, root), { recursive: true, withFileTypes: true })) {
    const path = `${f.parentPath}/${f.name}`.slice(root.pathname.length).replace("//", "/");
    if (f.isFile() && !/\.d\.ts$|\.txt$/.test(path)) files.push(path);
  }
}
files.push("style.css", "manifest.webmanifest");
files.sort();

const worker = new URL("sw.js", root), before = await readFile(worker, "utf8"), hash = createHash("sha256");
for (const f of files) hash.update(f).update(await readFile(new URL(f === "./" ? "index.html" : f, root)));
hash.update(before.replace(/^const (VERSION|FILES) = .*$/gm, ""));
const after = before.replace(/^const VERSION = .*$/m, `const VERSION = "${hash.digest("hex").slice(0, 10)}";`).replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(files)};`);
if (after !== before) await writeFile(worker, after);
console.log(`${files.length} files kept offline, version ${/VERSION = "(\w+)"/.exec(after)[1]}`);
