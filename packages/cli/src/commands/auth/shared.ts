import { VENDOR_IDS } from "@sendgrid-toolkit/sdk-ma";

export const vendorPositional = {
  kind: "tuple",
  parameters: [
    {
      brief: `Resource id: ${VENDOR_IDS.join(", ")}`,
      parse: String,
      placeholder: "resource",
    },
  ],
} as const;

export const keyFlag = {
  key: {
    kind: "parsed",
    parse: String,
    brief: "Only this credential (e.g. SENDGRID_ACCOUNTS); default: every key the resource uses",
    optional: true,
  },
} as const;

export const dryRunFlag = {
  "dry-run": {
    kind: "boolean",
    brief: "Validate and report what would change without touching the keychain",
    default: false,
  },
} as const;
