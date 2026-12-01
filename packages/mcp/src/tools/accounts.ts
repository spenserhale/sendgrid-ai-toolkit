import type { FastMCP } from "fastmcp";
import { z } from "zod";
import { loadConfig, redactedConfig, type LoadConfigOptions } from "@sendgrid-toolkit/sdk-ma";
import { READ_ONLY, respond } from "../lib/respond.js";
export async function listAccountStatus(options: LoadConfigOptions = {}) {
  return redactedConfig(await loadConfig(options));
}
export function registerAccountTools(server: FastMCP) {
  server.addTool({
    name: "list_accounts",
    description:
      "List configured account names, credential sources and keychain status without exposing keys or calling SendGrid.",
    annotations: { title: "List configured accounts", ...READ_ONLY, openWorldHint: false },
    parameters: z.object({}),
    execute: async () => respond(await listAccountStatus()),
  });
}
