# Configuration

CLI commands and MCP tools resolve credentials on each call. Precedence is process environment, nearest `.env`, OS keychain, user config file, defaults. Explicit environment or `.env` credentials avoid keychain reads entirely. `SENDGRID_ACCOUNTS` takes priority over the single-account `SENDGRID_API_KEY` within the selected configuration. A higher-precedence single-account credential suppresses keychain account lookup.

## OS keychain setup

Requires Bun 1.3+. Entries use service `sendgrid-toolkit` and account names matching environment variables. Resource `default` stores `SENDGRID_API_KEY`. Resource `accounts` stores the complete `SENDGRID_ACCOUNTS` JSON array as one protected value, preserving every account and API key. There is no plaintext account registry. Rotate an account by replacing the complete array.

```sh
sendgrid auth set default
pbpaste | sendgrid auth set default --stdin
op read 'op://Private/SendGrid/api-key' | sendgrid auth set default --stdin
# Clipboard contains [{"name":"brand-a","apiKey":"..."},{"name":"brand-b","apiKey":"..."}]
pbpaste | sendgrid auth set accounts --stdin
sendgrid auth list --json
sendgrid config show --json
```

Secrets are never accepted as command arguments or flag values. Hidden prompts write labels to stderr. Noninteractive calls require `--stdin`; input is trimmed and empty values rejected. Account JSON is validated before storing. `--key` accepts only the resource's environment name.

| Command                                  | Behavior                                         |
| ---------------------------------------- | ------------------------------------------------ | ----------------------------- |
| `auth set <default                       | accounts> [--stdin] [--key NAME] [--dry-run]`    | Store a credential or preview |
| `auth list [--format csv]`               | Show state and active source without values      |
| `auth delete <default                    | accounts> --yes [--key NAME] [--dry-run]`        | Delete selected entry         |
| `auth migrate [--dry-run] [--overwrite]` | Copy file credentials into keychain              |
| `config show`                            | Show account names, sources, and keychain status |

## Migration

```sh
bun --no-env-file packages/cli/src/bin.ts auth migrate --dry-run --json
bun --no-env-file packages/cli/src/bin.ts auth migrate --json
```

Migration copies credentials actively sourced from `.env` or the user config file. Existing entries are skipped unless `--overwrite`. Process environment credentials, including `op run` and CI, are ignored. Files are never edited. Remove credential lines from the returned `clean_up` files yourself: `.env` keeps overriding the keychain until removed. When invoking source with Bun, use `--no-env-file`; otherwise Bun's automatic dotenv loader classifies those values as process environment before the toolkit starts. The executable shebang already disables Bun's automatic loader.

## User configuration and switches

The optional JSON file defaults to `~/.config/sendgrid-toolkit/config.json` (or `$XDG_CONFIG_HOME/sendgrid-toolkit/config.json`). Override with `SENDGRID_CONFIG_FILE`. It maps environment names to string values, such as `{"SENDGRID_API_KEY":"..."}`. This file is plaintext; prefer the keychain.

Set `SENDGRID_KEYCHAIN=0` (also `false`, `no`, or `off`) in process environment or nearest `.env` to skip lookup. `@sendgrid-toolkit/sdk-ma` callers may pass `secretStore: null`. Its `loadConfig()` returns accounts, credential sources, and `keychain.status` (`ok`, `disabled`, or `unavailable`). `AccountManager.create()` uses it; synchronous constructors and resolvers remain compatible for explicitly supplied credentials. Node consumers receive unavailable status and continue with other sources.

## MCP setup

Recommended host configuration has no credential `env` block:

```json
{
  "mcpServers": {
    "sendgrid": {
      "command": "bun",
      "args": ["--no-env-file", "run", "/abs/path/packages/mcp/src/index.ts"]
    }
  }
}
```

Each tool call reloads keychain credentials, so rotation needs no host restart. MCP exposes no credential-writing or deletion tools.

## Platform caveats

macOS uses Keychain Services. Find entries in Keychain Access.app under service `sendgrid-toolkit`. A Bun upgrade, compiled binary, or GUI host may trigger an access dialog; select **Always Allow** for a trusted executable. Linux requires libsecret and a running Secret Service daemon, such as GNOME Keyring or KWallet; headless machines and CI usually lack one. Windows uses Credential Manager. Locked or unavailable stores produce status `unavailable` without crashing configuration loading. Lookup requires Bun; Node consumers can use explicit configuration.

The keychain protects credentials at rest. It does not protect them from code already running as your user. Never share terminal recordings or configuration containing real credentials.

The read-only MCP `list_accounts` tool reports account names, credential sources, and keychain status without making SendGrid API calls or returning credential values.
