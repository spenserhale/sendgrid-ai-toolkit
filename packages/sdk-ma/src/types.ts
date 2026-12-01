import type { ClearResult, Diagnosis, SerializedError } from "@sendgrid-toolkit/sdk";
import { z } from "zod";

export const AccountConfigSchema = z.object({
  name: z.string().min(1),
  apiKey: z.string().min(1),
  baseUrl: z.string().url().optional(),
  timeoutMs: z.number().int().positive().optional(),
});

export type AccountConfig = z.infer<typeof AccountConfigSchema>;

export const AccountsConfigSchema = z.array(AccountConfigSchema).min(1);

/**
 * Which accounts a destructive operation targets. Exactly one of `account`
 * or `allAccounts` must be provided; there is deliberately no default.
 */
export interface AccountScope {
  account?: string;
  allAccounts?: boolean;
}

export type MultiAccountResult<T> = {
  account: string;
  data: T;
  error?: SerializedError;
};

export type DiagnoseReport = {
  email: string;
  /** Look-back window applied to the Email Activity search (0 = unbounded). */
  activityWindowDays: number;
  accounts: MultiAccountResult<Diagnosis | null>[];
};

export type ClearReport = {
  email: string;
  dryRun: boolean;
  accounts: MultiAccountResult<ClearResult | null>[];
};
