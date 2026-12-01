# SendGrid SDK

Typed SendGrid deliverability client for **one account**: suppression lists, unsubscribe groups, Email Activity, and two composites. It does not send mail. For several accounts, use [`@sendgrid-toolkit/sdk-ma`](../sdk-ma).

The main entry depends only on `zod` and uses no Node or Bun API. The package is TypeScript source for now, so use Bun or a bundler: Node does not strip types inside `node_modules`.

```ts
import { SendgridClient, clearSuppressions, diagnoseEmail } from "@sendgrid-toolkit/sdk";

const client = new SendgridClient({ apiKey: "SG.xxx" });

const diagnosis = await diagnoseEmail(client, "someone@example.com");
// diagnosis.errors lists sources that could not be checked: unknown, not clean.

await clearSuppressions(client, "someone@example.com", { dryRun: true }); // preview
await clearSuppressions(client, "someone@example.com"); // delete where present
```

## Credentials on Node or Bun

`@sendgrid-toolkit/sdk/node` reads process environment, the nearest `.env`, the OS keychain (Bun 1.3+), and the user config file, in that order.

```ts
import { resolveCredentials } from "@sendgrid-toolkit/sdk/node";

const { values } = await resolveCredentials(["SENDGRID_API_KEY"]);
```

The synchronous `resolveConfig()` reads environment and `.env` only. See the repository's `docs/guides/configuration.md` and `docs/guides/security.md` for precedence, migration, and platform details.
