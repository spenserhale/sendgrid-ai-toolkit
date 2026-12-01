---
title: "0003: Single-account CLI takes the sendgrid name"
description: "The single-account binary is sendgrid, the multi-account binary is sendgrid-ma, and no release reuses the old asset name."
status: accepted
date: 2026-12-01
decision-makers: "Spenser Hale"
---

## Context

Today's `sendgrid` binary is multi-account. Its `upgrade` command downloads release asset `sendgrid-<os>-<arch>` and replaces itself. If a later release published a single-account binary under that asset name, existing installs would silently change product. Scripts would then check one account and report an address as clean, or clear it from one account only.

Each v0.2.0 and v0.3.0 binary asset had at most four downloads when this was decided, so a rename is cheap now.

## Options considered

1. **Multi-account keeps `sendgrid`**; single-account ships under another name. Nothing breaks, but binary names do not mirror `sdk` and `sdk-ma`.
2. **Single-account takes `sendgrid`**; multi-account becomes `sendgrid-ma`. Names match the packages. Existing users must move.

## Decision

We will give `sendgrid` to the single-account CLI and `sendgrid-ma` to the multi-account CLI, because the names then match the package layering. To make the move safe, when the CLI splits:

- No release after the split publishes `sendgrid-<os>-<arch>`. Assets are `sendgrid-cli-<os>-<arch>` (installed as `sendgrid`) and `sendgrid-ma-<os>-<arch>`. An old `upgrade` then fails on a 404 before it touches the installed binary.
- `sendgrid` refuses to run SendGrid operations when the existing credential precedence would select `SENDGRID_ACCOUNTS`, and points to `sendgrid-ma`.
- `scripts/install.sh` refuses to overwrite a pre-split `sendgrid` unless told to.

## Consequences

- Multi-account users must install `sendgrid-ma` and update scripts. Their old binary keeps working but can no longer upgrade itself, and its error names only the missing asset.
- The agent skill and MCP documentation that say `sendgrid` for multi-account use must change with the split.
- The asset name no longer equals the binary name, so `upgrade` and `install.sh` need a separate asset constant.
- Pinned installs of v0.3.0 and earlier still need the old asset name in `install.sh`.
- MCP binary and asset names are not decided here.

Until the CLI split ships, `sendgrid` stays multi-account.

## Revisit when

Binary downloads grow substantially before the CLI split ships, which raises the cost of renaming.

## Links

- Plan: [SDK split](../plans/2026-12-01-sdk-split.md)
- Related: [0002: Layer single-account and multi-account packages](0002-layer-single-and-multi-account-packages.md)
