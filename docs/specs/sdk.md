---
title: SDK
description: What the single-account SDK does, and what the multi-account package adds.
---

## Behavior

- `diagnoseEmail` checks every source for one client and reports a source it could not check under `errors`. Proven by `packages/sdk/tests/diagnose.test.ts`.
- `clearSuppressions` deletes only from lists the address is on, and sends no DELETE when `dryRun` is set. Proven by `packages/sdk/tests/clear.test.ts`.
- `sdk/node` resolves named credentials with the precedence in [keychain.md](keychain.md) and has no account concept. Proven by `packages/sdk/tests/credentials.test.ts`.
