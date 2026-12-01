---
title: "0002: Layer single-account and multi-account packages"
description: "Build multi-account packages on top of vanilla single-account ones instead of shipping one multi-account product."
status: accepted
date: 2026-12-01
decision-makers: "Spenser Hale"
---

## Context

The toolkit was built for a support team with one SendGrid account per brand, and every layer assumes fan-out. A vanilla TypeScript SDK could be published to npm for people with one account, but today they would get account-wrapped results and Node and Bun dependencies. The client itself needs only `zod`, and most CLI and MCP operations are functions of one client, so the layers can be separated without duplicating logic.

## Options considered

1. **Layered packages**: `sdk` and `sdk-ma`, later `cli`/`cli-ma` and `mcp`/`mcp-ma` over a shared `cli-kit`. Each consumer installs the product that fits. Costs more packages, READMEs, and release artifacts.
2. **One SDK with subpath exports**: `sdk` and `sdk/multi`. Least publishing work. Multi-account adds no dependencies, so install size barely differs, but the products are less distinct.
3. **Split the SDK only**: CLI and MCP stay multi-account. Cheapest. Single-account users keep account-wrapped output and scope flags.

## Decision

We will layer packages, with `-ma` packages depending on the vanilla ones and never the reverse, because each consumer can then choose the product that fits while the code is shared. Node-only concerns live in the `sdk/node` subpath so the main entry runs anywhere. The rule that destructive operations need an explicit account scope belongs to the `-ma` packages.

## Consequences

- A vanilla SDK can be published without carrying account, filesystem, or keychain code in its main entry.
- `sdk` and `sdk-ma` must be versioned in lockstep, or consumers may load two copies and `instanceof SendgridError` fails.
- New operations are written against one client in `sdk`, then exposed through each consumer. Adding a command touches more packages than before.
- Single-account deletes will have no scope flags, so the single CLI needs its own confirmation (`--yes` alongside `--dry-run`), to be designed in the CLI phase.

## Revisit when

Nobody uses the single-account packages after they are published, or lockstep releases become a burden.

## Links

- Plan: [SDK split](../plans/2026-12-01-sdk-split.md)
- Related: [0001: OS keychain credential storage](0001-os-keychain-credential-store.md)
