import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { SendgridError } from "../errors.js";
import { DEFAULT_BASE_URL, DEFAULT_TIMEOUT_MS, type SendgridConfig } from "../types.js";
import { findEnvFile, loadEnv, parseEnv } from "./env.js";
import type { Env } from "./env.js";

/** Read SENDGRID_TIMEOUT_MS. Throws E_CONFIG unless it is unset or a positive integer. */
export function readTimeout(env: Env): number | undefined {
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

/** Where the user config file lives: explicit option, env, .env, then the XDG default. */
export function resolveConfigFile(
  configFile: string | null | undefined,
  env: Env,
  fileValues: Env,
): string | null {
  if (configFile === null) return null;
  return (
    configFile ??
    env.SENDGRID_CONFIG_FILE ??
    fileValues.SENDGRID_CONFIG_FILE ??
    join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "sendgrid-toolkit", "config.json")
  );
}

/** Read the user config file. Throws E_CONFIG unless it maps names to strings. */
export function readConfigFile(configFile: string | null): Env {
  if (!configFile || !existsSync(configFile)) return {};
  try {
    const raw: unknown = JSON.parse(readFileSync(configFile, "utf8"));
    if (
      !raw ||
      typeof raw !== "object" ||
      Array.isArray(raw) ||
      Object.values(raw).some((v) => typeof v !== "string")
    )
      throw new Error("invalid shape");
    return raw as Env;
  } catch {
    throw new SendgridError({ code: "E_CONFIG", message: "Invalid user configuration JSON" });
  }
}

/** Values from the nearest .env at or above `cwd`, without touching process.env. */
export function readNearestEnv(cwd: string): { file: string | null; values: Env } {
  const file = findEnvFile(cwd);
  return { file, values: file ? parseEnv(readFileSync(file, "utf8")) : {} };
}

/** Resolve non-secret output preference without touching the keychain or process.env. */
export function resolveConfiguredOutput(
  options: { env?: Env; cwd?: string; configFile?: string | null } = {},
): string | undefined {
  const env = options.env ?? process.env;
  if (env.SENDGRID_OUTPUT) return env.SENDGRID_OUTPUT;
  const { values } = readNearestEnv(options.cwd ?? process.cwd());
  if (values.SENDGRID_OUTPUT) return values.SENDGRID_OUTPUT;
  const configFile = resolveConfigFile(options.configFile, env, values);
  if (!configFile || !existsSync(configFile)) return undefined;
  try {
    const saved = JSON.parse(readFileSync(configFile, "utf8"));
    return typeof saved?.SENDGRID_OUTPUT === "string" ? saved.SENDGRID_OUTPUT : undefined;
  } catch {
    throw new SendgridError({ code: "E_CONFIG", message: "Invalid user configuration JSON" });
  }
}
