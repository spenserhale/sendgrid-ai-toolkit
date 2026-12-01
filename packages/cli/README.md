# SendGrid SDK

## OS keychain credentials

Store a single key with `sendgrid auth set default`, or protect every account's key by piping the complete SENDGRID_ACCOUNTS JSON to `sendgrid auth set accounts --stdin`. Use `auth list`, `auth migrate --dry-run`, and `config show` to inspect state without exposing secrets. The service is `sendgrid-toolkit`; Bun 1.3+ is required for lookup. CLI and MCP load credentials on each operation. MCP needs no env block: use `bun --no-env-file run /abs/path/packages/mcp/src/index.ts`. `@sendgrid-toolkit/sdk-ma` callers use `await loadConfig()` or `await AccountManager.create()`; existing synchronous APIs remain available. See the repository's `docs/guides/configuration.md` and `docs/guides/security.md` for precedence, migration, and platform details.
