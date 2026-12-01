# SendGrid SDK, multi-account

[`@sendgrid-toolkit/sdk`](../sdk) across every configured account. Re-exports all of `sdk`, so install only this package.

```ts
import { AccountManager } from "@sendgrid-toolkit/sdk-ma";

const manager = await AccountManager.create(); // SENDGRID_ACCOUNTS, or SENDGRID_API_KEY as "default"

const report = await manager.diagnose("someone@example.com"); // every account
await manager.clearSuppressions("someone@example.com", { allAccounts: true, dryRun: true });
await manager.runAcrossAccounts((client) => client.getBlocks()); // anything else
```

One failing account yields a structured `error` for that account and does not stop the others. `clearSuppressions` requires `account` or `allAccounts: true`; there is no default. `runAcrossAccounts` does not check scope and runs on every account unless you name one, so get the target from `resolveScope` before you write anything with it.

`sdk` and `sdk-ma` share a version. `create()` and `loadConfig()` read the OS keychain; `new AccountManager()` and `resolveAccounts()` stay synchronous and read environment and `.env` only. See the repository's `docs/guides/configuration.md` for credential setup.
