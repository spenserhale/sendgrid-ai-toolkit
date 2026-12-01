import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vite-plus/test";

const PACKAGES = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Literal module names in static imports, re-exports, `import()`, and `require()`. */
function specifiers(source: string): string[] {
  return [...source.matchAll(/\b(?:from|import|require)\s*\(?\s*(["'`])([^"'`\n]+)\1/g)].map(
    (m) => m[2]!,
  );
}

function sources(pkg: string): string[] {
  const root = join(PACKAGES, pkg, "src");
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(root, f));
}

/** Import-rule violations in one file's source. */
function violations(pkg: string, file: string, source: string): string[] {
  const found: string[] = [];
  for (const spec of specifiers(source)) {
    if (spec.startsWith(".")) {
      const target = relative(join(PACKAGES, pkg), resolve(dirname(file), spec));
      if (target.startsWith("..")) found.push(`${spec} leaves packages/${pkg}`);
    } else if (spec.startsWith("@sendgrid-toolkit/") && !PUBLIC[pkg]!.includes(spec)) {
      found.push(`${spec} is not a public entry packages/${pkg} may use`);
    }
  }
  return found;
}

const SDK_ENTRIES = ["@sendgrid-toolkit/sdk", "@sendgrid-toolkit/sdk/node"];
const PUBLIC: Record<string, string[]> = {
  sdk: [],
  "sdk-ma": SDK_ENTRIES,
  cli: [...SDK_ENTRIES, "@sendgrid-toolkit/sdk-ma"],
  mcp: [...SDK_ENTRIES, "@sendgrid-toolkit/sdk-ma"],
};

it.each(Object.keys(PUBLIC))("%s imports other packages only through public entries", (pkg) => {
  const files = sources(pkg);
  expect(files.length).toBeGreaterThan(3);
  for (const file of files) {
    expect(violations(pkg, file, readFileSync(file, "utf8")), file).toEqual([]);
  }
});

it.each([
  ["sdk", 'import "@sendgrid-toolkit/sdk-ma";'],
  ["sdk", "export const x = () => import(`@sendgrid-toolkit/mcp`);"],
  ["sdk", 'import { x } from "../../cli/src/app.js";'],
  ["sdk-ma", 'import { x } from "../../sdk/src/errors.js";'],
  ["sdk-ma", 'import { x } from "@sendgrid-toolkit/sdk/src/errors.js";'],
  ["sdk-ma", 'export * from "@sendgrid-toolkit/cli";'],
])("rejects in %s: %s", (pkg, source) => {
  expect(violations(pkg, join(PACKAGES, pkg, "src/probe.ts"), source)).toHaveLength(1);
});

/**
 * `tsconfig.main.json` compiles the main entry without Node or Bun types, so
 * `bun run typecheck` rejects their modules and globals. This covers what the
 * compiler cannot see: computed imports and untyped access to globals.
 */
it("main entry depends only on zod and loads nothing dynamically", () => {
  const queue = [join(PACKAGES, "sdk/src/index.ts")];
  const files = new Set<string>();
  const packages = new Set<string>();
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, "utf8");
    expect(source, file).not.toMatch(/\bimport\s*\(|\brequire\b|\b(?:process|Bun|Buffer)\b/);
    for (const spec of specifiers(source)) {
      if (spec.startsWith(".")) queue.push(resolve(dirname(file), spec.replace(/\.js$/, ".ts")));
      else packages.add(spec);
    }
  }
  expect([...files]).toContain(join(PACKAGES, "sdk/src/client.ts"));
  expect([...packages]).toEqual(["zod"]);
});
