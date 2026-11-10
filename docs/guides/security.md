# Credential security

Use `sendgrid auth set default` or `sendgrid auth set accounts` for persistent OS-protected storage without plaintext credential files. Keys enter through a hidden TTY prompt or explicit `--stdin`, never argv. Output and `config show` omit values. The accounts resource stores the complete multi-account JSON as a protected keychain entry; all account keys remain encrypted at rest.

MCP has no secret write/delete tools. Configuration lookup tolerates unavailable keychains and preserves explicit credentials. No plaintext fallback is created. Tests inject in-memory SecretStore implementations; subprocess tests disable lookup with SENDGRID_KEYCHAIN=0 and never access the real keychain. Migration does not remove plaintext files; clean them up manually after checking stored entries.

The OS store protects credentials at rest, not against code running as the same user. See [configuration](configuration.md) for platform access dialogs and daemon requirements.
