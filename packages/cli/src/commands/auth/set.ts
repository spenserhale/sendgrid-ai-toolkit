import { buildCommand } from "@stricli/core";
import { loadConfig, SendgridError } from "@sendgrid-toolkit/sdk-ma";
import { bunSecretStore } from "@sendgrid-toolkit/sdk/node";
import { parseVendorId, selectCredentialKeys, setCredentials } from "../../lib/auth.js";
import { runCommand } from "../../lib/errors.js";
import { formatFlags, type FormatFlagValues } from "../../lib/flags.js";
import { emit } from "../../lib/output.js";
import { promptHidden, readAllStdin, stdinIsInteractive } from "../../lib/prompt.js";
import { dryRunFlag, keyFlag, vendorPositional } from "./shared.js";

interface AuthSetFlags extends FormatFlagValues {
  readonly key?: string;
  readonly stdin: boolean;
  readonly "dry-run": boolean;
}

export const authSetCommand = buildCommand({
  docs: {
    brief: "Store a resource key in the OS keychain (hidden prompt, or --stdin)",
    fullDescription:
      "Saves the key under keychain service `sendgrid-toolkit`, named by its env var (e.g. SENDGRID_API_KEY). " +
      "On a terminal it prompts with hidden input. For scripts and agents, pipe the value with " +
      "--stdin. The accounts resource accepts the complete SENDGRID_ACCOUNTS JSON array. The key " +
      "is never accepted as an argument, so it stays out of shell history and process listings. " +
      "Env vars and .env files still take precedence over the keychain; the output flags a stored " +
      "key that one of them shadows.",
  },
  parameters: {
    positional: vendorPositional,
    flags: {
      ...keyFlag,
      stdin: {
        kind: "boolean",
        brief: "Read the key from stdin instead of prompting (non-interactive)",
        default: false,
      },
      ...dryRunFlag,
      ...formatFlags,
    },
  },
  async func(this: void, flags: AuthSetFlags, resourceArg: string) {
    await runCommand(async () => {
      const resource = parseVendorId(resourceArg);
      const keys = selectCredentialKeys(resource, flags.key);

      let readValue: (key: string) => Promise<string>;
      if (flags.stdin) {
        if (keys.length > 1) {
          throw new SendgridError({
            code: "E_VALIDATION",
            message: `${resource} uses ${keys.length} keys; --stdin stores one per call`,
            validValues: keys,
            hint: `Run once per key: ... | sendgrid auth set ${resource} --key ${keys[0]} --stdin`,
          });
        }
        const piped = await readAllStdin();
        readValue = async () => piped;
      } else {
        if (!stdinIsInteractive()) {
          throw new SendgridError({
            code: "E_VALIDATION",
            message: "No terminal to prompt on",
            hint: `Pipe the key instead: ... | sendgrid auth set ${resource} --stdin`,
          });
        }
        readValue = (key) => promptHidden(`${key}: `);
      }

      const config = await loadConfig({ secretStore: null });
      const result = await setCredentials({
        vendor: resource,
        keys,
        readValue,
        store: bunSecretStore(),
        config,
        dryRun: flags["dry-run"],
      });
      await emit(result, flags, {
        text: () =>
          result.credentials
            .map(
              (credential) =>
                `${credential.action} ${credential.key} in ${result.store}` +
                (credential.shadowed_by
                  ? ` (warning: ${credential.shadowed_by} still overrides it)`
                  : ""),
            )
            .join("\n"),
      });
    });
  },
});
