import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findEnvFile, parseEnv } from "./env.js";
import { CREDENTIAL_KEYS, bunSecretStore, readKeychainValues } from "./secrets.js";
import type { SendgridConfig, AccountConfig } from "./types.js";
import { AccountsConfigSchema, DEFAULT_BASE_URL, DEFAULT_TIMEOUT_MS } from "./types.js";
import { SendgridError } from "./errors.js";
import { loadEnv } from "./env.js";

export type Env = Record<string, string | undefined>;

/**
 * Environment variables read by the toolkit. Documented here so the CLI's
 * introspection and the README stay in sync with the code.
 */
export const ENVIRONMENT = {
  SENDGRID_KEYCHAIN: "Set 0 to disable OS keychain lookup",
  SENDGRID_CONFIG_FILE: "User JSON config file with environment-named settings",
  SENDGRID_ACCOUNTS: 'JSON array of { "name", "apiKey", "baseUrl"?, "timeoutMs"? } (preferred)',
  SENDGRID_API_KEY:
    'Single API key; becomes an account named "default" when SENDGRID_ACCOUNTS is unset',
  SENDGRID_BASE_URL: `API base URL (default ${DEFAULT_BASE_URL})`,
  SENDGRID_TIMEOUT_MS: `Per-request timeout in milliseconds (default ${DEFAULT_TIMEOUT_MS})`,
  SENDGRID_OUTPUT: "Default output format for the CLI and MCP server: text | json | toon",
} as const;

function readTimeout(env: Env): number | undefined {
  const raw = env.SENDGRID_TIMEOUT_MS;
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new SendgridError({
      code: "E_CONFIG",
      message: "SENDGRID_TIMEOUT_MS must be a positive integer (milliseconds)",
      got: raw,
    });
  }
  return n;
}

/**
 * Resolve a single-client configuration from environment variables.
 * Throws E_CONFIG when no API key is available.
 */
export function resolveConfig(
  overrides: Partial<SendgridConfig> = {},
  env: Env = process.env,
): SendgridConfig {
  if (env === process.env) loadEnv();

  const apiKey = overrides.apiKey ?? env.SENDGRID_API_KEY;
  if (!apiKey) {
    throw new SendgridError({
      code: "E_CONFIG",
      message: "No API key configured. Set SENDGRID_API_KEY (or use SENDGRID_ACCOUNTS).",
      hint: "Copy .env.example to .env and fill in your keys",
    });
  }

  return {
    apiKey,
    baseUrl: overrides.baseUrl ?? env.SENDGRID_BASE_URL ?? DEFAULT_BASE_URL,
    timeoutMs: overrides.timeoutMs ?? readTimeout(env) ?? DEFAULT_TIMEOUT_MS,
  };
}

/**
 * Resolve multi-account configuration from environment variables.
 *
 * Priority:
 * 1. `overrides` (explicit list, no env lookup)
 * 2. SENDGRID_ACCOUNTS — JSON array of { name, apiKey, baseUrl?, timeoutMs? }
 * 3. SENDGRID_API_KEY  — single account named "default"
 */
export function resolveAccounts(
  overrides?: AccountConfig[],
  env: Env = process.env,
): AccountConfig[] {
  if (overrides) return overrides;
  if (env === process.env) loadEnv();

  const defaultTimeout = readTimeout(env);
  const defaultBaseUrl = env.SENDGRID_BASE_URL;

  const accountsJson = env.SENDGRID_ACCOUNTS;
  if (accountsJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(accountsJson);
    } catch (err) {
      throw new SendgridError({
        code: "E_CONFIG",
        message: "SENDGRID_ACCOUNTS is not valid JSON",
        hint: 'Expected e.g. [{"name":"brand-a","apiKey":"SG.xxx"}]',
        cause: err,
      });
    }
    const result = AccountsConfigSchema.safeParse(parsed);
    if (!result.success) {
      throw new SendgridError({
        code: "E_CONFIG",
        message: `SENDGRID_ACCOUNTS is malformed: ${result.error.issues
          .map((i) => `${i.path.join(".") || "(root)"} ${i.message}`)
          .join("; ")}`,
        hint: 'Expected a non-empty array of {"name","apiKey","baseUrl"?,"timeoutMs"?}',
      });
    }
    const names = new Set<string>();
    for (const acct of result.data) {
      if (names.has(acct.name)) {
        throw new SendgridError({
          code: "E_CONFIG",
          message: `SENDGRID_ACCOUNTS has duplicate account name "${acct.name}"`,
        });
      }
      names.add(acct.name);
    }
    return result.data.map((acct) => ({
      ...acct,
      baseUrl: acct.baseUrl ?? defaultBaseUrl,
      timeoutMs: acct.timeoutMs ?? defaultTimeout,
    }));
  }

  const apiKey = env.SENDGRID_API_KEY;
  if (apiKey) {
    return [{ name: "default", apiKey, baseUrl: defaultBaseUrl, timeoutMs: defaultTimeout }];
  }

  throw new SendgridError({
    code: "E_CONFIG",
    message: "No accounts configured. Set SENDGRID_ACCOUNTS or SENDGRID_API_KEY.",
    hint: "Copy .env.example to .env and fill in your keys",
  });
}

/** Async configuration with OS credential lookup; synchronous APIs remain compatible. */
export interface ResolvedConfig {
  accounts: AccountConfig[];
  credentials: Record<string, Record<string, string | undefined>>;
  credentialSources: Record<string, string>;
  keychain: { status: import("./secrets.js").KeychainStatus; error?: string };
  configFile: string | null;
}
export interface LoadConfigOptions {
  env?: Env;
  cwd?: string;
  configFile?: string | null;
  secretStore?: import("./secrets.js").SecretStore | null;
  keychainValues?: Record<string, string>;
  keychain?: ResolvedConfig["keychain"];
}
export function resolveStoredConfig(options: LoadConfigOptions = {}): ResolvedConfig {
  const env = options.env ?? process.env;
  const file = findEnvFile(options.cwd ?? process.cwd());
  const fileValues = file ? parseEnv(readFileSync(file, "utf8")) : {};
  const configFile =
    options.configFile === null
      ? null
      : (options.configFile ??
        env.SENDGRID_CONFIG_FILE ??
        fileValues.SENDGRID_CONFIG_FILE ??
        join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "sendgrid-toolkit", "config.json"));
  let saved: Env = {};
  if (configFile && existsSync(configFile)) {
    try {
      const raw: unknown = JSON.parse(readFileSync(configFile, "utf8"));
      if (
        !raw ||
        typeof raw !== "object" ||
        Array.isArray(raw) ||
        Object.values(raw).some((v) => typeof v !== "string")
      )
        throw new Error("invalid shape");
      saved = raw as Env;
    } catch {
      throw new SendgridError({ code: "E_CONFIG", message: "Invalid user configuration JSON" });
    }
  }
  const merged: Env = {
    ...saved,
    ...fileValues,
    ...Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== "")),
  };
  const credentialSources: Record<string, string> = {};
  for (const key of CREDENTIAL_KEYS) {
    const value = env[key] || fileValues[key] || options.keychainValues?.[key] || saved[key];
    merged[key] = value;
    credentialSources[key] = env[key]
      ? "env"
      : fileValues[key]
        ? `envfile:${file}`
        : options.keychainValues?.[key]
          ? "keychain"
          : saved[key]
            ? `config:${configFile}`
            : "missing";
  }
  const rank = (source: string | undefined) =>
    source === "env"
      ? 4
      : source?.startsWith("envfile:")
        ? 3
        : source === "keychain"
          ? 2
          : source?.startsWith("config:")
            ? 1
            : 0;
  const accountEnv = { ...merged };
  if (rank(credentialSources.SENDGRID_API_KEY) > rank(credentialSources.SENDGRID_ACCOUNTS))
    delete accountEnv.SENDGRID_ACCOUNTS;
  const accounts =
    accountEnv.SENDGRID_ACCOUNTS || accountEnv.SENDGRID_API_KEY
      ? resolveAccounts(undefined, accountEnv)
      : [];
  return {
    accounts,
    credentialSources,
    credentials: {
      accounts: { SENDGRID_ACCOUNTS: merged.SENDGRID_ACCOUNTS },
      default: { SENDGRID_API_KEY: merged.SENDGRID_API_KEY },
    },
    configFile,
    keychain: options.keychain ?? { status: "disabled" },
  };
}
export async function loadConfig(options: LoadConfigOptions = {}): Promise<ResolvedConfig> {
  const env = options.env ?? process.env;
  const file = findEnvFile(options.cwd ?? process.cwd());
  const values = file ? parseEnv(readFileSync(file, "utf8")) : {};
  const disabled =
    options.secretStore === null ||
    ["0", "false", "no", "off"].includes(
      (env.SENDGRID_KEYCHAIN ?? values.SENDGRID_KEYCHAIN ?? "").trim().toLowerCase(),
    );
  if (disabled) return resolveStoredConfig({ ...options, keychain: { status: "disabled" } });
  // Account JSON and the single-key fallback are alternatives; explicit credentials avoid all prompts.
  if (
    env.SENDGRID_ACCOUNTS ||
    values.SENDGRID_ACCOUNTS ||
    env.SENDGRID_API_KEY ||
    values.SENDGRID_API_KEY
  )
    return resolveStoredConfig({ ...options, keychain: { status: "ok" } });
  const result = await readKeychainValues(options.secretStore ?? bunSecretStore(), CREDENTIAL_KEYS);
  return resolveStoredConfig({
    ...options,
    keychainValues: result.values,
    keychain: { status: result.status, ...(result.error ? { error: result.error } : {}) },
  });
}
export function redactedConfig(config: ResolvedConfig) {
  return {
    accounts: config.accounts.map(({ name }) => ({ name })),
    credential_sources: config.credentialSources,
    keychain: config.keychain,
    config_file: config.configFile,
  };
}

/** Resolve non-secret output preference without touching the keychain or process.env. */
export function resolveConfiguredOutput(
  options: Pick<LoadConfigOptions, "env" | "cwd" | "configFile"> = {},
): string | undefined {
  const env = options.env ?? process.env;
  if (env.SENDGRID_OUTPUT) return env.SENDGRID_OUTPUT;
  const file = findEnvFile(options.cwd ?? process.cwd());
  const values = file ? parseEnv(readFileSync(file, "utf8")) : {};
  if (values.SENDGRID_OUTPUT) return values.SENDGRID_OUTPUT;
  const configFile =
    options.configFile === null
      ? null
      : (options.configFile ??
        env.SENDGRID_CONFIG_FILE ??
        values.SENDGRID_CONFIG_FILE ??
        join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "sendgrid-toolkit", "config.json"));
  if (!configFile || !existsSync(configFile)) return undefined;
  try {
    const saved = JSON.parse(readFileSync(configFile, "utf8"));
    return typeof saved?.SENDGRID_OUTPUT === "string" ? saved.SENDGRID_OUTPUT : undefined;
  } catch {
    throw new SendgridError({ code: "E_CONFIG", message: "Invalid user configuration JSON" });
  }
}
