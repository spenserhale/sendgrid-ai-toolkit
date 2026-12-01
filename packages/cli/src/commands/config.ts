import { buildCommand } from "@stricli/core";
import { loadConfig, redactedConfig } from "@sendgrid-toolkit/sdk-ma";
import { formatFlags, type FormatFlagValues } from "../lib/flags.js";
import { emit } from "../lib/output.js";
import { runCommand } from "../lib/errors.js";
export const configShowCommand = buildCommand({
  docs: { brief: "Show redacted configuration and credential sources" },
  parameters: { flags: formatFlags },
  async func(this: void, flags: FormatFlagValues) {
    await runCommand(async () => {
      const result = redactedConfig(await loadConfig());
      emit(result, flags, { text: () => JSON.stringify(result, null, 2) });
    });
  },
});
