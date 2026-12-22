import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const adminRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distRoot = resolve(adminRoot, "dist");
const htmlPath = resolve(distRoot, "index.html");
const base = (process.env.VITE_BASE ?? "/").trim() || "/";

if (!existsSync(htmlPath)) throw new Error("Admin build is missing dist/index.html.");
const html = readFileSync(htmlPath, "utf8");
const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
const javascript = references.filter((path) => /\.js(?:\?.*)?$/.test(path));
const stylesheets = references.filter((path) => /\.css(?:\?.*)?$/.test(path));

if (javascript.length === 0 || stylesheets.length === 0) {
  throw new Error("Admin HTML must link at least one JavaScript bundle and one stylesheet.");
}

for (const assetPath of [...javascript, ...stylesheets]) {
  const url = new URL(assetPath, "https://uokay.invalid");
  if (url.origin !== "https://uokay.invalid" || !url.pathname.startsWith(base)) {
    throw new Error(`Admin asset path does not match VITE_BASE: ${assetPath}`);
  }
  const diskPath = resolve(distRoot, decodeURIComponent(url.pathname.slice(base.length)));
  const diskRelative = relative(distRoot, diskPath);
  if (!diskRelative || diskRelative === ".." || diskRelative.startsWith(`..${sep}`) || !existsSync(diskPath)) {
    throw new Error(`Admin asset is missing from the build: ${assetPath}`);
  }
}

console.log(`Verified Admin assets for ${base}: ${javascript.length} JavaScript and ${stylesheets.length} stylesheet file(s).`);
