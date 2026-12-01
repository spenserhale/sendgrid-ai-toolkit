import { expect, it } from "vite-plus/test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  setCredentials,
  listCredentials,
  migrateCredentials,
  deleteCredentials,
} from "../src/lib/auth.js";
import { resolveStoredConfig } from "@sendgrid-toolkit/sdk-ma";
import { type SecretStore } from "@sendgrid-toolkit/sdk/node";
function setup() {
  const values: Record<string, string> = {};
  const store: SecretStore = {
    description: "memory",
    get: async (k) => values[k] ?? null,
    set: async (k, v) => {
      values[k] = v;
    },
    delete: async (k) => {
      const existed = k in values;
      delete values[k];
      return existed;
    },
  };
  const config = resolveStoredConfig({
    env: { SENDGRID_API_KEY: "env-secret" },
    cwd: "/tmp",
    configFile: null,
  });
  return {
    values,
    store,
    config,
    vendor: "default" as const,
    keys: ["SENDGRID_API_KEY"],
    readValue: async () => " secret ",
    dryRun: false,
  };
}
it("trims, reports shadowing, and never echoes values", async () => {
  const s = setup();
  const result = await setCredentials(s);
  expect(s.values.SENDGRID_API_KEY).toBe("secret");
  expect(result.credentials[0]?.shadowed_by).toBe("env");
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(JSON.stringify(await listCredentials(s.store, s.config))).not.toContain("secret");
});
it("dry run writes nothing and empty input fails", async () => {
  const s = setup();
  await setCredentials({ ...s, dryRun: true });
  expect(s.values).toEqual({});
  await expect(setCredentials({ ...s, readValue: async () => "  " })).rejects.toMatchObject({
    code: "E_VALIDATION",
  });
});
it("validates multi-account JSON before writing", async () => {
  const s = setup();
  await expect(
    setCredentials({
      ...s,
      vendor: "accounts",
      keys: ["SENDGRID_ACCOUNTS"],
      readValue: async () => "invalid-secret",
    }),
  ).rejects.toMatchObject({ code: "E_VALIDATION" });
  expect(s.values).toEqual({});
});
it("migrates plaintext sources, skips existing keys, ignores env, returns cleanup", async () => {
  const s = setup();
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-auth-"));
  try {
    writeFileSync(join(cwd, ".env"), "SENDGRID_API_KEY=project-secret");
    const config = resolveStoredConfig({ env: {}, cwd, configFile: null });
    const dry = await migrateCredentials({ ...s, config, dryRun: true, overwrite: false });
    expect(s.values).toEqual({});
    expect(dry.clean_up).toEqual([join(cwd, ".env")]);
    await migrateCredentials({ ...s, config, overwrite: false });
    expect(s.values.SENDGRID_API_KEY).toBe("project-secret");
    expect(
      (await migrateCredentials({ ...s, config, overwrite: false })).credentials[0]?.action,
    ).toBe("skipped_exists");
    expect((await migrateCredentials({ ...s, overwrite: true })).credentials).toEqual([]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("reports shadowing across alternative credential resources", async () => {
  const s = setup();
  const accounts = await setCredentials({
    ...s,
    vendor: "accounts",
    keys: ["SENDGRID_ACCOUNTS"],
    readValue: async () => '[{"name":"a","apiKey":"secret"}]',
  });
  expect(accounts.credentials[0]?.shadowed_by).toBe("env");
  const config = resolveStoredConfig({
    env: { SENDGRID_ACCOUNTS: '[{"name":"a","apiKey":"env-secret"}]' },
    cwd: "/tmp",
    configFile: null,
  });
  expect((await setCredentials({ ...s, config })).credentials[0]?.shadowed_by).toBe("env");
});

it("unavailable list reports unknown and delete reports missing", async () => {
  const s = setup();
  s.store.get = async () => {
    throw new Error("locked");
  };
  expect(
    (await listCredentials(s.store, s.config)).credentials.every(
      (row) => row.keychain === "unknown",
    ),
  ).toBe(true);
  const result = await deleteCredentials({
    vendor: "default",
    keys: ["SENDGRID_API_KEY"],
    store: s.store,
    dryRun: false,
  });
  expect(result.credentials[0]?.action).toBe("not_found");
});
it("migrates user config credentials", async () => {
  const s = setup();
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-config-migrate-"));
  try {
    const file = join(cwd, "config.json");
    writeFileSync(file, JSON.stringify({ SENDGRID_API_KEY: "user-secret" }));
    const config = resolveStoredConfig({ env: {}, cwd, configFile: file });
    const result = await migrateCredentials({ ...s, config, overwrite: false });
    expect(s.values.SENDGRID_API_KEY).toBe("user-secret");
    expect(result.clean_up).toEqual([file]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
