# Changelog

## [Unreleased]

### Added

- SDK: `diagnoseEmail` and `clearSuppressions` work on one client without an account wrapper.
- SDK: `@sendgrid-toolkit/sdk/node` entry with a credential resolver for any named credentials.
- `@sendgrid-toolkit/sdk-ma`: multi-account package built on the SDK. CLI and MCP use it and behave as before.

### Changed

- SDK: `AccountDiagnosis` is now `Diagnosis` and `AccountClearResult` is now `ClearResult`. Fields are unchanged.
- SDK: the main entry is single-account and depends only on `zod`. `AccountManager`, `loadConfig`, `resolveAccounts`, and the account types moved to `sdk-ma`; keychain, `.env`, and `resolveConfig` moved to `sdk/node`.

## 0.3.0

### Added

- OS keychain credential storage through Bun.secrets, including full multi-account configurations.
- Auth set/list/delete/migrate commands with hidden input, explicit stdin, dry run, and redacted structured output.
- Async SDK configuration and AccountManager factory; CLI and MCP reload stored credentials per operation.
- Redacted config show, source tracking, keychain status, CSV output, and setup/security documentation.
