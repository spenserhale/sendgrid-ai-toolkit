---
title: OS keychain credential storage
status: done
date: 2026-11-09
---

## Intent and design

Add Bun.secrets storage using sendgrid-toolkit service and primary environment names. SENDGRID_ACCOUNTS stores the existing multi-account JSON as one protected credential, preserving names, keys, and account settings without a plaintext registry. SENDGRID_API_KEY supports the default account. Keep synchronous SDK resolution compatible; add asynchronous loadConfig and AccountManager.create for CLI/MCP. Read nearest .env separately to preserve provenance. Process env wins over .env, keychain, user config, defaults. Explicit credentials suppress keychain reads. Auth uses injected stores and never accepts secrets in argv. No MCP credential writes.

## Acceptance criteria

In-memory tests prove precedence, unavailable/disabled stores, missing-only reads, trim/validation, dry run, redaction and migration. CLI subprocess checks prove stdin is explicit, dry run never echoes secrets, and delete requires yes. Existing suite, lint, typecheck and skill generation pass.

## Rulings

Use encrypted SENDGRID_ACCOUNTS JSON rather than a plaintext account registry: preserves existing env names and arbitrary account names. Cost if wrong: medium, individual account rotation requires replacing the JSON.
No tests access the OS store. Manual dummy credential checks must avoid existing entries.

## Tasks

1. SDK tests fail, then implement SecretStore, provenance and async configuration/factory.
2. CLI tests fail, then implement injected auth logic, hidden prompts and thin commands; wire MCP and CLI factories.
3. Document setup/security/spec and regenerate skill; bump 0.3.0; verify test, lint, typecheck and bundle.

## Verification note

`bun test` cannot execute this project's existing vite-plus/test imports: it reports “Vitest failed to find the current suite.” Use the documented `bun run test` (vp test) runner instead. Tests inject stores and disable keychain lookup in subprocesses.

## Final verification

106 tests pass through `bun run test`; lint, typecheck, vocabulary checks and JS bundles pass. On macOS, checked empty entries before writing dummy credentials, verified CLI source/status and native Keychain lookup, verified hidden TTY input is not echoed, and verified MCP stdio `list_accounts` discovers two stored accounts without an env block. Both dummy entries were deleted afterward. Review findings about output defaults and cross-resource shadowing were fixed with regression tests.
