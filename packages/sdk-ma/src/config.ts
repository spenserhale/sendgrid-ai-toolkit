import { DEFAULT_BASE_URL, DEFAULT_TIMEOUT_MS, SendgridError } from "@sendgrid-toolkit/sdk";
import {
  loadEnv,
  outranks,
  readTimeout,
  resolveCredentials,
  resolveStoredCredentials,
  type CredentialOptions,
  type Env,
  type KeychainState,
  type ResolvedCredentials,
} from "@sendgrid-toolkit/sdk/node";
import { CREDENTIAL_KEYS } from "./credentials.js";
import { AccountsConfigSchema, type AccountConfig } from "./types.js";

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
  keychain: KeychainState;
  configFile: string | null;
}

export type LoadConfigOptions = CredentialOptions;

/**
 * Turn resolved credentials into accounts. SENDGRID_ACCOUNTS wins unless
 * SENDGRID_API_KEY comes from a strictly higher-precedence source.
 */
function toConfig(resolved: ResolvedCredentials): ResolvedConfig {
  const { SENDGRID_ACCOUNTS, SENDGRID_API_KEY } = resolved.values;
  const apiKeyWins = outranks(
    resolved.sources.SENDGRID_API_KEY,
    resolved.sources.SENDGRID_ACCOUNTS,
  );
  const accountEnv: Env = {
    ...resolved.settings,
    SENDGRID_API_KEY,
    SENDGRID_ACCOUNTS: apiKeyWins ? undefined : SENDGRID_ACCOUNTS,
  };
  const accounts =
    accountEnv.SENDGRID_ACCOUNTS || accountEnv.SENDGRID_API_KEY
      ? resolveAccounts(undefined, accountEnv)
      : [];
  return {
    accounts,
    credentialSources: resolved.sources,
    credentials: {
      accounts: { SENDGRID_ACCOUNTS },
      default: { SENDGRID_API_KEY },
    },
    configFile: resolved.configFile,
    keychain: resolved.keychain,
  };
}

export function resolveStoredConfig(options: LoadConfigOptions = {}): ResolvedConfig {
  return toConfig(resolveStoredCredentials(CREDENTIAL_KEYS, options));
}

export async function loadConfig(options: LoadConfigOptions = {}): Promise<ResolvedConfig> {
  return toConfig(await resolveCredentials(CREDENTIAL_KEYS, options));
}

export function redactedConfig(config: ResolvedConfig) {
  return {
    accounts: config.accounts.map(({ name }) => ({ name })),
    credential_sources: config.credentialSources,
    keychain: config.keychain,
    config_file: config.configFile,
  };
}
