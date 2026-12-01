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

/** Write a user config file that sets SENDGRID_API_KEY to `key`. */
function writeConfig(cwd: string, name: string, key: string): string {
  const path = join(cwd, name);
  writeFileSync(path, JSON.stringify({ SENDGRID_API_KEY: key }));
  return path;
}

it("falls back to the user config file after the keychain", async () => {
  const { reads, options } = setup();
  const configFile = writeConfig(options.cwd, "config.json", "SG.config");

  const result = await resolveCredentials(["SENDGRID_API_KEY"], { ...options, configFile });

  expect(reads).toEqual(["SENDGRID_API_KEY"]);
  expect(result.values.SENDGRID_API_KEY).toBe("SG.config");
  expect(result.sources.SENDGRID_API_KEY).toBe(`config:${configFile}`);
});

it("finds the config file through the environment, then .env", async () => {
  const { options } = setup();
  const fromFile = writeConfig(options.cwd, "file.json", "SG.file");
  const fromEnv = writeConfig(options.cwd, "env.json", "SG.env");
  writeFileSync(join(options.cwd, ".env"), `SENDGRID_CONFIG_FILE=${fromFile}`);
  const resolveWith = (env: Record<string, string>) =>
    resolveCredentials(["SENDGRID_API_KEY"], { ...options, configFile: undefined, env });

  expect((await resolveWith({})).values.SENDGRID_API_KEY).toBe("SG.file");
  expect((await resolveWith({ SENDGRID_CONFIG_FILE: fromEnv })).values.SENDGRID_API_KEY).toBe(
    "SG.env",
  );
});

it("rejects a config file that is not JSON", async () => {
  const { options } = setup();
  const configFile = join(options.cwd, "config.json");
  writeFileSync(configFile, "{bad");

  await expect(
    resolveCredentials(["SENDGRID_API_KEY"], { ...options, configFile }),
  ).rejects.toMatchObject({ code: "E_CONFIG" });
});

it.each(["0", "false", "no", "off", " OFF "])(
  "SENDGRID_KEYCHAIN=%j disables lookup",
  async (value) => {
    const { reads, options } = setup({ SENDGRID_API_KEY: "SG.x" });

    const result = await resolveCredentials(["SENDGRID_API_KEY"], {
      ...options,
      env: { SENDGRID_KEYCHAIN: value },
    });

    expect(reads).toEqual([]);
    expect(result.keychain).toEqual({ status: "disabled" });
    expect(result.sources.SENDGRID_API_KEY).toBe("missing");
  },
);

it("SENDGRID_KEYCHAIN=1 leaves lookup on", async () => {
  const { reads, options } = setup({ SENDGRID_API_KEY: "SG.x" });

  await resolveCredentials(["SENDGRID_API_KEY"], { ...options, env: { SENDGRID_KEYCHAIN: "1" } });

  expect(reads).toEqual(["SENDGRID_API_KEY"]);
});

it("a null secretStore disables lookup", async () => {
  const { options } = setup();

  const result = await resolveCredentials(["SENDGRID_API_KEY"], { ...options, secretStore: null });

  expect(result.keychain).toEqual({ status: "disabled" });
});

it("reports a failing keychain and keeps the other sources", async () => {
  const { options } = setup();
  const configFile = writeConfig(options.cwd, "config.json", "SG.config");
  options.secretStore.get = async () => {
    throw new Error("locked");
  };

  const result = await resolveCredentials(["SENDGRID_API_KEY"], { ...options, configFile });

  expect(result.keychain).toEqual({ status: "unavailable", error: "Error: locked" });
  expect(result.values.SENDGRID_API_KEY).toBe("SG.config");
});

it("an empty environment value does not hide a lower source", async () => {
  const { options } = setup();
  writeFileSync(
    join(options.cwd, ".env"),
    "SENDGRID_API_KEY=SG.file\nSENDGRID_BASE_URL=https://file.test",
  );

  const result = await resolveCredentials(["SENDGRID_API_KEY"], {
    ...options,
    env: { SENDGRID_API_KEY: "", SENDGRID_BASE_URL: "" },
  });

  expect(result.values.SENDGRID_API_KEY).toBe("SG.file");
  expect(result.settings.SENDGRID_BASE_URL).toBe("https://file.test");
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
