// Copies the three outside pieces this app uses into the repo, so it runs offline and never calls another site.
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

await copyFile(from("@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2"), to("fonts/archivo.woff2"));

const version = async (name) => JSON.parse(await readFile(from(`${name}/package.json`), "utf8")).version;
const licence = (name, file = "LICENSE") => readFile(from(`${name}/${file}`), "utf8");
await writeFile(to("vendor/LICENSES.txt"), [
  `Preact ${await version("preact")} (MIT)\n\n${await licence("preact")}`,
  `PDF.js ${await version("pdfjs-dist")} (Apache 2.0)\n\n${await licence("pdfjs-dist")}`,
  `Archivo font (SIL Open Font License 1.1)\n\n${await licence("@fontsource-variable/archivo")}`,
].join("\n\n----------------------------------------\n\n"));
console.log("vendor/ and fonts/ are up to date");
