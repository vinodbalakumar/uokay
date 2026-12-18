import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const appRoot = path.resolve(import.meta.dirname, "..");
const ignoredDirectories = new Set(["node_modules", ".expo", "android", "ios", "dist"]);

function findTsxFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) files.push(...findTsxFiles(path.join(directory, entry.name)));
    } else if (entry.name.endsWith(".tsx")) {
      files.push(path.join(directory, entry.name));
    }
  }
  return files;
}

test("mobile TSX has no same-line whitespace-only text children", () => {
  const offenders = [];
  for (const file of findTsxFiles(appRoot)) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isJsxText(node)) {
        const text = node.getText(source);
        if (/^\s+$/.test(text) && !/[\r\n]/.test(text)) {
          const position = source.getLineAndCharacterOfPosition(node.getStart(source));
          offenders.push(`${path.relative(appRoot, file)}:${position.line + 1}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(offenders, [], `Whitespace JSX text nodes render outside Text: ${offenders.join(", ")}`);
});
