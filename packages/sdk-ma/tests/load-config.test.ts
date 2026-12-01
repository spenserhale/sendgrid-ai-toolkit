import { expect, it, afterEach } from "vite-plus/test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, redactedConfig } from "../src/config.js";
import { readKeychainValues, type SecretStore } from "@sendgrid-toolkit/sdk/node";
const dirs: string[] = [];
function setup() {
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-secrets-"));
  dirs.push(cwd);
  const values: Record<string, string> = { SENDGRID_API_KEY: "stored-secret" };
  const calls: string[] = [];
  const store: SecretStore = {
    description: "memory",
    get: async (key) => {
      calls.push(key);
      return values[key] ?? null;
    },
    set: async (k, v) => {
      values[k] = v;
    },
    delete: async (k) => delete values[k],
  };
  return { cwd, env: {}, configFile: null, store, values, calls };
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
it("loads account array from keychain and redacts all keys", async () => {
  const s = setup();
  s.values.SENDGRID_ACCOUNTS =
    '[{"name":"brand-a","apiKey":"a-secret"},{"name":"brand-b","apiKey":"b-secret"}]';
  const c = await loadConfig({ ...s, secretStore: s.store });
  expect(c.accounts.map((a) => a.name)).toEqual(["brand-a", "brand-b"]);
  expect(c.credentialSources.SENDGRID_ACCOUNTS).toBe("keychain");
  expect(JSON.stringify(redactedConfig(c))).not.toContain("secret");
});
it("preserves env > nearest env file > keychain > user config", async () => {
  const s = setup();
  const file = join(s.cwd, "config.json");
  writeFileSync(file, JSON.stringify({ SENDGRID_API_KEY: "file-secret" }));
  expect(
    (await loadConfig({ ...s, configFile: file, secretStore: s.store })).accounts[0]?.apiKey,
  ).toBe("stored-secret");
  writeFileSync(join(s.cwd, ".env"), "SENDGRID_API_KEY=project-secret");
  expect(
    (await loadConfig({ ...s, configFile: file, secretStore: s.store })).accounts[0]?.apiKey,
  ).toBe("project-secret");
  expect(
    (
      await loadConfig({
        ...s,
        env: { SENDGRID_API_KEY: "env-secret" },
        configFile: file,
        secretStore: s.store,
      })
    ).accounts[0]?.apiKey,
  ).toBe("env-secret");
});
it("explicit credentials and disabled switch make no store calls", async () => {
  const s = setup();
  await loadConfig({ ...s, env: { SENDGRID_API_KEY: "env" }, secretStore: s.store });
  expect(s.calls).toEqual([]);
  const c = await loadConfig({ ...s, env: { SENDGRID_KEYCHAIN: "0" }, secretStore: s.store });
  expect(c.keychain.status).toBe("disabled");
  expect(s.calls).toEqual([]);
  writeFileSync(join(s.cwd, ".env"), "SENDGRID_KEYCHAIN=off");
  expect((await loadConfig({ ...s, secretStore: s.store })).keychain.status).toBe("disabled");
  expect(s.calls).toEqual([]);
});
it("reports unavailable store and retains config fallback", async () => {
  const s = setup();
  s.store.get = async () => {
    throw new Error("locked");
  };
  const c = await loadConfig({ ...s, secretStore: s.store });
  expect(c.keychain.status).toBe("unavailable");
  expect((await readKeychainValues(s.store, ["SENDGRID_API_KEY"])).values).toEqual({});
  const explicit = await loadConfig({
    ...s,
    env: { SENDGRID_API_KEY: "env" },
    secretStore: s.store,
  });
  expect(explicit.accounts[0]?.apiKey).toBe("env");
});
it("SENDGRID_API_KEY wins only from a strictly higher source than SENDGRID_ACCOUNTS", async () => {
  const s = setup();
  const file = join(s.cwd, "config.json");
  const accounts = '[{"name":"brand-a","apiKey":"a-secret"}]';
  writeFileSync(file, JSON.stringify({ SENDGRID_ACCOUNTS: accounts }));
  const names = async (env: Record<string, string>) =>
    (await loadConfig({ ...s, env, configFile: file, secretStore: s.store })).accounts.map(
      (a) => a.name,
    );
  expect(await names({ SENDGRID_API_KEY: "env-secret" })).toEqual(["default"]);
  expect(await names({ SENDGRID_API_KEY: "env-secret", SENDGRID_ACCOUNTS: accounts })).toEqual([
    "brand-a",
  ]);
});
it("passes base URL and timeout settings to accounts", async () => {
  const s = setup();
  const env = { SENDGRID_BASE_URL: "https://eu.test", SENDGRID_TIMEOUT_MS: "5000" };
  const { accounts } = await loadConfig({ ...s, env, secretStore: s.store });
  expect(accounts).toMatchObject([
    { name: "default", apiKey: "stored-secret", baseUrl: "https://eu.test", timeoutMs: 5000 },
  ]);
});
