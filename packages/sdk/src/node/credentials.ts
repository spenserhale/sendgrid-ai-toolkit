import { readConfigFile, readNearestEnv, resolveConfigFile } from "./config.js";
import type { Env } from "./env.js";
import {
  bunSecretStore,
  readKeychainValues,
  type KeychainStatus,
  type SecretStore,
} from "./secrets.js";

export interface KeychainState {
  status: KeychainStatus;
  error?: string;
}

export interface CredentialOptions {
  env?: Env;
  cwd?: string;
  /** User config file path; `null` reads none. */
  configFile?: string | null;
  /** Credential store; `null` disables keychain lookup. Default: the OS keychain. */
  secretStore?: SecretStore | null;
  keychainValues?: Record<string, string>;
  keychain?: KeychainState;
}

export interface ResolvedCredentials {
  /** One entry per requested name. */
  values: Record<string, string | undefined>;
  /** `env`, `envfile:<path>`, `keychain`, `config:<path>`, or `missing`, per requested name. */
  sources: Record<string, string>;
  /** Non-credential settings from the same layers. */
  settings: { SENDGRID_BASE_URL?: string; SENDGRID_TIMEOUT_MS?: string };
  keychain: KeychainState;
  configFile: string | null;
}

function rank(source: string | undefined): number {
  if (source === "env") return 4;
  if (source?.startsWith("envfile:")) return 3;
  if (source === "keychain") return 2;
  if (source?.startsWith("config:")) return 1;
  return 0;
}

/** True when credential source `a` strictly takes precedence over `b`. */
export function outranks(a: string | undefined, b: string | undefined): boolean {
  return rank(a) > rank(b);
}

/**
 * Resolve named credentials from process env, the nearest .env, already-read
 * keychain values, and the user config file, in that order. No keychain access.
 */
export function resolveStoredCredentials(
  names: readonly string[],
  options: CredentialOptions = {},
): ResolvedCredentials {
  const env = options.env ?? process.env;
  const { file, values: fileValues } = readNearestEnv(options.cwd ?? process.cwd());
  const configFile = resolveConfigFile(options.configFile, env, fileValues);
  const saved = readConfigFile(configFile);

  const merged: Env = {
    ...saved,
    ...fileValues,
    ...Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== "")),
  };

  const values: ResolvedCredentials["values"] = {};
  const sources: ResolvedCredentials["sources"] = {};
  for (const name of names) {
    const keychainValue = options.keychainValues?.[name];
    values[name] = env[name] || fileValues[name] || keychainValue || saved[name];
    sources[name] = env[name]
      ? "env"
      : fileValues[name]
        ? `envfile:${file}`
        : keychainValue
          ? "keychain"
          : saved[name]
            ? `config:${configFile}`
            : "missing";
  }

  return {
    values,
    sources,
    settings: {
      SENDGRID_BASE_URL: merged.SENDGRID_BASE_URL,
      SENDGRID_TIMEOUT_MS: merged.SENDGRID_TIMEOUT_MS,
    },
    keychain: options.keychain ?? { status: "disabled" },
    configFile,
  };
}

/**
 * Resolve named credentials, reading the keychain only when none of them is set
 * in process env or the nearest .env. A keychain failure is reported in
 * `keychain.status` instead of thrown.
 */
export async function resolveCredentials(
  names: readonly string[],
  options: CredentialOptions = {},
): Promise<ResolvedCredentials> {
  const env = options.env ?? process.env;
  const { values: fileValues } = readNearestEnv(options.cwd ?? process.cwd());
  const disabled =
    options.secretStore === null ||
    ["0", "false", "no", "off"].includes(
      (env.SENDGRID_KEYCHAIN ?? fileValues.SENDGRID_KEYCHAIN ?? "").trim().toLowerCase(),
    );
  if (disabled)
    return resolveStoredCredentials(names, { ...options, keychain: { status: "disabled" } });
  if (names.some((name) => env[name] || fileValues[name]))
    return resolveStoredCredentials(names, { ...options, keychain: { status: "ok" } });

  const result = await readKeychainValues(options.secretStore ?? bunSecretStore(), names);
  return resolveStoredCredentials(names, {
    ...options,
    keychainValues: result.values,
    keychain: { status: result.status, ...(result.error ? { error: result.error } : {}) },
  });
}
