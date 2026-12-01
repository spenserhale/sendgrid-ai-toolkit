import { afterEach, expect, it } from "vite-plus/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { outranks, resolveCredentials, type SecretStore } from "../src/node/index.js";

const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** An isolated cwd plus an in-memory keychain that records which names are read. */
function setup(stored: Record<string, string> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-credentials-"));
  dirs.push(cwd);
  const reads: string[] = [];
  const secretStore: SecretStore = {
    description: "memory",
    get: async (name) => {
      reads.push(name);
      return stored[name] ?? null;
    },
    set: async () => {},
    delete: async () => false,
  };
  return { reads, options: { cwd, env: {}, configFile: null, secretStore } };
}

const ACCOUNTS_JSON = '[{"name":"a","apiKey":"SG.a"}]';

it("never looks up a name it was not asked for", async () => {
  const { reads, options } = setup({ SENDGRID_API_KEY: "SG.x", SENDGRID_ACCOUNTS: ACCOUNTS_JSON });

  const result = await resolveCredentials(["SENDGRID_API_KEY"], options);

  expect(reads).toEqual(["SENDGRID_API_KEY"]);
  expect(result.values).toEqual({ SENDGRID_API_KEY: "SG.x" });
  expect(result.sources).toEqual({ SENDGRID_API_KEY: "keychain" });
});

it("ignores an unrequested credential in the environment", async () => {
  const { reads, options } = setup({ SENDGRID_API_KEY: "SG.x" });

  const result = await resolveCredentials(["SENDGRID_API_KEY"], {
    ...options,
    env: { SENDGRID_ACCOUNTS: ACCOUNTS_JSON },
  });

  expect(reads).toEqual(["SENDGRID_API_KEY"]);
  expect(JSON.stringify(result)).not.toContain("SENDGRID_ACCOUNTS");
  expect(JSON.stringify(result)).not.toContain("SG.a");
});

it("skips the keychain when a requested name is set explicitly", async () => {
  const { reads, options } = setup({ SENDGRID_API_KEY: "SG.stored" });
  writeFileSync(join(options.cwd, ".env"), "SENDGRID_API_KEY=SG.file");

  const result = await resolveCredentials(["SENDGRID_API_KEY"], options);

  expect(reads).toEqual([]);
  expect(result.values.SENDGRID_API_KEY).toBe("SG.file");
  expect(result.sources.SENDGRID_API_KEY).toBe(`envfile:${join(options.cwd, ".env")}`);
});

it("returns non-credential settings from the merged layers", async () => {
  const { options } = setup();
  writeFileSync(join(options.cwd, ".env"), "SENDGRID_TIMEOUT_MS=5000");

  const result = await resolveCredentials(["SENDGRID_API_KEY"], {
    ...options,
    env: { SENDGRID_BASE_URL: "https://eu.test" },
  });

  expect(result.settings).toEqual({
    SENDGRID_BASE_URL: "https://eu.test",
    SENDGRID_TIMEOUT_MS: "5000",
  });
  expect(result.sources.SENDGRID_API_KEY).toBe("missing");
});

it.each(["toString", "constructor", "__proto__"])(
  "reports %s as missing instead of an object built-in",
  async (name) => {
    const { reads, options } = setup();

    const result = await resolveCredentials([name], options);

    expect(reads).toEqual([name]);
    expect(Object.entries(result.values)).toEqual([[name, undefined]]);
    expect(Object.entries(result.sources)).toEqual([[name, "missing"]]);
  },
);

it("ranks sources env > envfile > keychain > config > missing", () => {
  const ordered = ["env", "envfile:/a/.env", "keychain", "config:/a/config.json", "missing"];
  for (let i = 1; i < ordered.length; i++) {
    expect(outranks(ordered[i - 1], ordered[i])).toBe(true);
    expect(outranks(ordered[i], ordered[i - 1])).toBe(false);
  }
  expect(outranks("env", "env")).toBe(false);
});
