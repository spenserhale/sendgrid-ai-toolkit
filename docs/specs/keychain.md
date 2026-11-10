# Keychain credential behavior

The service is sendgrid-toolkit. Primary credentials are SENDGRID_API_KEY and SENDGRID_ACCOUNTS. The accounts entry preserves the full validated array, allowing independent account API keys without a plaintext registry. Process environment overrides nearest .env, which overrides keychain, user config and defaults. Explicit credentials suppress keychain reads. Missing lookups run in parallel; failure reports unavailable. SENDGRID_KEYCHAIN=0 disables reads.

Auth set trims input, rejects empty/invalid account JSON, uses explicit stdin or hidden prompts, supports dry run, and reports shadowing. List reports state and source without values. Delete requires yes. Migrate copies active file credentials, skips existing entries unless overwrite, ignores environment credentials, returns cleanup paths, and never edits files. CLI/MCP reload configuration per operation. MCP has no credential mutations.

The read-only MCP `list_accounts` tool reports account names, credential sources, and keychain status without making SendGrid API calls or returning credential values.
