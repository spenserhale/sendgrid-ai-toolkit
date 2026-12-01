import { DEFAULT_ACTIVITY_DAYS } from "./activity.js";
import { clearSuppressions, type ClearSuppressionsOptions } from "./clear.js";
import { SendgridClient } from "./client.js";
import { loadConfig, resolveAccounts } from "./config.js";
import { diagnoseEmail, type DiagnoseEmailOptions } from "./diagnose.js";
import { SendgridError, serializeError } from "./errors.js";
import type {
  AccountConfig,
  AccountScope,
  ClearReport,
  ClearResult,
  DiagnoseReport,
  Diagnosis,
  MultiAccountResult,
} from "./types.js";
import { DEFAULT_BASE_URL } from "./types.js";

export interface DiagnoseOptions extends DiagnoseEmailOptions {
  /** Restrict to one account by name (default: all). */
  account?: string;
}

export interface ClearOptions extends AccountScope, ClearSuppressionsOptions {}

export class AccountManager {
  static async create(): Promise<AccountManager> {
    const config = await loadConfig();
    if (!config.accounts.length)
      throw new SendgridError({
        code: "E_CONFIG",
        message: "No accounts configured",
        hint: "Run sendgrid auth set default or sendgrid auth set accounts",
      });
    return new AccountManager(config.accounts);
  }
  private readonly clients: Map<string, SendgridClient>;

  constructor(accounts?: AccountConfig[]) {
    this.clients = new Map();
    for (const acct of resolveAccounts(accounts)) {
      this.clients.set(
        acct.name,
        new SendgridClient({
          apiKey: acct.apiKey,
          baseUrl: acct.baseUrl ?? DEFAULT_BASE_URL,
          ...(acct.timeoutMs !== undefined ? { timeoutMs: acct.timeoutMs } : {}),
        }),
      );
    }
  }

  getClient(accountName: string): SendgridClient {
    const client = this.clients.get(accountName);
    if (!client) {
      throw new SendgridError({
        code: "E_VALIDATION",
        message: `Unknown account "${accountName}"`,
        got: accountName,
        validValues: this.getAccountNames(),
        hint: "Account names come from SENDGRID_ACCOUNTS",
      });
    }
    return client;
  }

  getAccountNames(): string[] {
    return [...this.clients.keys()];
  }

  /**
   * Validate the target scope of a destructive operation. Exactly one of
   * `account` or `allAccounts` is required; there is no "everything" default.
   * Returns the account name to target, or `undefined` for all accounts.
   */
  resolveScope(scope: AccountScope): string | undefined {
    if (scope.account && scope.allAccounts) {
      throw new SendgridError({
        code: "E_VALIDATION",
        message: "Specify either a single account or all accounts, not both",
        hint: "Drop --all-accounts, or drop --account",
      });
    }
    if (scope.account) {
      this.getClient(scope.account); // validates the name
      return scope.account;
    }
    if (scope.allAccounts) return undefined;
    throw new SendgridError({
      code: "E_VALIDATION",
      message: "Destructive operations need an explicit target: one account, or all accounts",
      hint: `Pass --account <name> (one of: ${this.getAccountNames().join(", ")}) or --all-accounts`,
      validValues: this.getAccountNames(),
    });
  }

  /**
   * Run an operation across all accounts (or a specific one) in parallel.
   * Uses Promise.allSettled so one failing account doesn't block others.
   * Per-account failures land in `error` as a structured record.
   */
  async runAcrossAccounts<T>(
    operation: (client: SendgridClient, accountName: string) => Promise<T>,
    accountName?: string,
  ): Promise<MultiAccountResult<T>[]> {
    const targets = accountName
      ? [{ name: accountName, client: this.getClient(accountName) }]
      : [...this.clients.entries()].map(([name, client]) => ({ name, client }));

    const settled = await Promise.allSettled(
      targets.map(({ name, client }) =>
        operation(client, name).then((data) => ({ account: name, data })),
      ),
    );

    return settled.map((result, i) =>
      result.status === "fulfilled"
        ? result.value
        : {
            account: targets[i]!.name,
            data: null as T,
            error: serializeError(result.reason),
          },
    );
  }

  // -------------------------------------------------------------------------
  // diagnose
  // -------------------------------------------------------------------------

  /**
   * Diagnose delivery issues for an email address across all accounts.
   * Checks: email activity, blocks, bounces, spam reports, invalid emails,
   * global suppression, and unsubscribe-group suppressions.
   *
   * A source that fails is recorded in `errors` (not silently treated as empty)
   * so "no data" and "could not check" stay distinguishable.
   */
  async diagnose(email: string, options: DiagnoseOptions = {}): Promise<DiagnoseReport> {
    const days = options.days ?? DEFAULT_ACTIVITY_DAYS;
    const accounts = await this.runAcrossAccounts<Diagnosis>(
      (client) => diagnoseEmail(client, email, { days }),
      options.account,
    );
    return { email, activityWindowDays: days, accounts };
  }

  // -------------------------------------------------------------------------
  // clear suppressions
  // -------------------------------------------------------------------------

  /**
   * Remove an address from every suppression list it appears on, per account.
   * Requires an explicit scope. With `dryRun`, reports `would_remove` actions
   * and performs no DELETE calls.
   */
  async clearSuppressions(email: string, options: ClearOptions): Promise<ClearReport> {
    const target = this.resolveScope(options);
    const { dryRun = false, lists } = options;
    const accounts = await this.runAcrossAccounts<ClearResult>(
      (client) => clearSuppressions(client, email, { dryRun, lists }),
      target,
    );
    return { email, dryRun, accounts };
  }
}
