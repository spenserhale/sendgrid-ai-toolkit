---
title: SDK
description: What the single-account SDK does, and what the multi-account package adds.
---

## Behavior

- `diagnoseEmail` checks every source for one client and reports a source it could not check under `errors`. Proven by `packages/sdk/tests/diagnose.test.ts`.
- `clearSuppressions` deletes only from lists the address is on, and sends no DELETE when `dryRun` is set. Proven by `packages/sdk/tests/clear.test.ts`.
- `sdk/node` resolves named credentials with the precedence in [keychain.md](keychain.md) and has no account concept. Proven by `packages/sdk/tests/credentials.test.ts`.
- The `sdk` main entry depends only on `zod` and uses no Node or Bun API. Packages import each other only through public entries. Proven by `packages/sdk/tests/boundaries.test.ts`, and by `packages/sdk/tsconfig.main.json`, which compiles the main entry without Node or Bun types in `bun run typecheck`.
- `AccountManager.clearSuppressions` requires an explicit account or all-accounts scope. `runAcrossAccounts` does not check scope; a caller that writes with it gets the target from `resolveScope`. `sdk-ma` re-exports `sdk` and shares its version. Proven by `packages/sdk-ma/tests/account-manager.test.ts` and `packages/sdk-ma/tests/instance.test.ts`.
