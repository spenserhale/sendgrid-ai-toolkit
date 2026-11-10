import { expect, it, afterEach } from "vite-plus/test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function cli(args: string[], input?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-e2e-"));
  dirs.push(cwd);
  return spawnSync("bun", ["--no-env-file", resolve("packages/cli/src/bin.ts"), ...args], {
    cwd,
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      SENDGRID_KEYCHAIN: "0",
      SENDGRID_API_KEY: "",
      SENDGRID_ACCOUNTS: "",
      SENDGRID_OUTPUT: "json",
    },
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
}
it("noninteractive auth requires explicit stdin", () => {
  expect(cli(["auth", "set", "default"]).status).toBe(2);
});
it("stdin dry run succeeds without echo", () => {
  const result = cli(["auth", "set", "default", "--stdin", "--dry-run"], "top-secret\n");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("would_store");
  expect(result.stdout + result.stderr).not.toContain("top-secret");
});
it("accounts stdin accepts full multi-account JSON", () => {
  const result = cli(
    ["auth", "set", "accounts", "--stdin", "--dry-run"],
    '[{"name":"a","apiKey":"secret-a"},{"name":"b","apiKey":"secret-b"}]',
  );
  expect(result.status).toBe(0);
  expect(result.stdout).not.toContain("secret-a");
});
it("delete requires yes and unknown resources fail", () => {
  expect(cli(["auth", "delete", "default"]).status).toBe(2);
  expect(cli(["auth", "set", "unknown", "--stdin", "--dry-run"], "secret").status).toBe(2);
});
