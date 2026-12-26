// Copies the outside pieces this app uses into the repo, so it runs offline and never calls another site.
// Only needed after changing a version in package.json:  npm install && npm run vendor
import { build } from "esbuild";
import { copyFile, readFile, writeFile } from "node:fs/promises";

const from = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const to = (p) => new URL(`../${p}`, import.meta.url);

// Preact and its hooks, as one file.
await build({
  stdin: { contents: `export * from "preact"; export * from "preact/hooks";`, resolveDir: new URL("..", import.meta.url).pathname },
  bundle: true, minify: true, format: "esm", target: "es2020", outfile: to("vendor/preact.js").pathname, legalComments: "none",
});
await writeFile(to("vendor/preact.d.ts"), `export * from "preact";\nexport * from "preact/hooks";\n`);

// Mozilla's PDF reader. The "legacy" build also runs on phones that are a few years old.
await copyFile(from("pdfjs-dist/legacy/build/pdf.min.mjs"), to("vendor/pdf.js"));
await copyFile(from("pdfjs-dist/legacy/build/pdf.worker.min.mjs"), to("vendor/pdf.worker.js"));

await copyFile(from("@fontsource-variable/national-park/files/national-park-latin-wght-normal.woff2"), to("fonts/national-park.woff2"));

// Only the icons the app uses. Solid ones by name, outlined ones ending in "-bold".
const SOLID = `house mountains graduation-cap exam gear-six pencil-simple question folder-open flask book-open push-pin brain calendar-dots file-text envelope-simple keyboard
  signpost list-checks bell-ringing clock tent confetti warning flag-pennant device-mobile floppy-disk`.split(/\s+/);
const OUTLINED = `house mountains graduation-cap exam gear-six plus check x caret-right caret-left caret-down arrow-right arrow-counter-clockwise trash upload-simple download-simple calendar-plus pencil-simple`.split(/\s+/);
const icon = async (style, name) => [style === "bold" ? `${name}-bold` : name, /<path d="([^"]+)"\/>/.exec(await readFile(from(`@phosphor-icons/core/assets/${style}/${name}-${style}.svg`), "utf8"))[1]];
const icons = await Promise.all([...SOLID.map((n) => icon("fill", n)), ...OUTLINED.map((n) => icon("bold", n))]);
await writeFile(to("src/ui/icons.ts"), `// Made by tools/vendor.mjs. Icons by Phosphor (MIT), each drawn on a 256 by 256 square.\nexport const ICONS = {\n${icons.map(([name, path]) => `  "${name}": "${path}",\n`).join("")}} as const;\nexport type IconName = keyof typeof ICONS;\n`);

const version = async (name) => JSON.parse(await readFile(from(`${name}/package.json`), "utf8")).version;
const licence = (name, file = "LICENSE") => readFile(from(`${name}/${file}`), "utf8");
await writeFile(to("vendor/LICENSES.txt"), [
  `Preact ${await version("preact")} (MIT)\n\n${await licence("preact")}`,
  `PDF.js ${await version("pdfjs-dist")} (Apache 2.0)\n\n${await licence("pdfjs-dist")}`,
  `National Park font (SIL Open Font License 1.1)\n\n${await licence("@fontsource-variable/national-park")}`,
  `Phosphor Icons ${await version("@phosphor-icons/core")} (MIT)\n\n${await licence("@phosphor-icons/core")}`,
].join("\n\n----------------------------------------\n\n"));
console.log("vendor/ and fonts/ are up to date");
