import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vite-plus/test";

const SDK = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function code(file: string): string {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

function specifiers(file: string): string[] {
  return [...code(file).matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
}

/** Every file reachable from `entry` by relative imports, and every package it names. */
function walk(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    for (const spec of specifiers(file)) {
      if (spec.startsWith(".")) queue.push(resolve(dirname(file), spec.replace(/\.js$/, ".ts")));
      else packages.add(spec);
    }
  }
  return { files, packages };
}

it("main entry depends only on zod and uses no Node or Bun API", () => {
  const { files, packages } = walk(join(SDK, "src/index.ts"));
  expect([...files]).toContain(join(SDK, "src/client.ts"));
  expect([...packages]).toEqual(["zod"]);
  for (const file of files) {
    expect(code(file), file).not.toMatch(/\b(?:process|Bun)\b/);
  }
});

it("sdk never imports a package built on top of it", () => {
  const sources = readdirSync(SDK, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.includes("node_modules"))
    .map((f) => join(SDK, f));
  expect(sources.length).toBeGreaterThan(10);
  for (const file of sources) {
    for (const spec of specifiers(file)) {
      expect(spec, file).not.toMatch(/^@sendgrid-toolkit\/(?:sdk-ma|cli|mcp)\b/);
      expect(spec, file).not.toMatch(/\.\.\/(?:sdk-ma|cli|mcp)\//);
    }
  }
});
