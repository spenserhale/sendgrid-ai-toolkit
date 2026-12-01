import type { SendgridClient } from "./client.js";
import { SendgridError, serializeError } from "./errors.js";
import { settle, valueOr, type Settled } from "./settle.js";
import {
  SUPPRESSION_LISTS,
  type ClearAction,
  type ClearResult,
  type DiagnoseSourceError,
  type SuppressionList,
} from "./types.js";

export interface ClearSuppressionsOptions {
  /** Report what would be removed without calling any DELETE endpoint. */
  dryRun?: boolean;
  /** Restrict to specific lists. Default: every list the address appears on. */
  lists?: readonly SuppressionList[];
}

/**
 * Remove an address from every suppression list it appears on, with one client.
 * Each list is checked first, and only lists where the address is present get a
 * DELETE. With `dryRun`, reports `would_remove` actions and performs no DELETE calls.
 */
export async function clearSuppressions(
  client: SendgridClient,
  email: string,
  options: ClearSuppressionsOptions = {},
): Promise<ClearResult> {
  // Read before the first await: a caller may reuse `options` while lookups run.
  const dryRun = options.dryRun ?? false;
  const wanted = new Set<SuppressionList>(options.lists ?? SUPPRESSION_LISTS);
  const found = await findSuppressions(client, email, wanted);
  const actions: ClearAction[] = [];

  for (const planned of found.actions) {
    if (dryRun) {
      actions.push({ ...planned, status: "would_remove" });
      continue;
    }
    try {
      await performRemoval(client, email, planned);
      actions.push({ ...planned, status: "removed" });
    } catch (err) {
      actions.push({ ...planned, status: "failed", error: serializeError(err) });
    }
  }

  return { actions, errors: found.errors };
}

type PlannedAction = Omit<ClearAction, "status">;

async function findSuppressions(
  client: SendgridClient,
  email: string,
  wanted: Set<SuppressionList>,
): Promise<{ actions: PlannedAction[]; errors: DiagnoseSourceError[] }> {
  const checks: Array<Promise<Settled<PlannedAction[]>>> = [];

  if (wanted.has("blocks")) {
    checks.push(
      settle(
        "blocks",
        client.getBlocks({ email }).then((r) => (r.length ? [{ list: "blocks" }] : [])),
      ),
    );
  }
  if (wanted.has("bounces")) {
    checks.push(
      settle(
        "bounces",
        client.getBounces({ email }).then((r) => (r.length ? [{ list: "bounces" }] : [])),
      ),
    );
  }
  if (wanted.has("spamReports")) {
    checks.push(
      settle(
        "spamReports",
        client.getSpamReports({ email }).then((r) => (r.length ? [{ list: "spamReports" }] : [])),
      ),
    );
  }
  if (wanted.has("invalidEmails")) {
    checks.push(
      settle(
        "invalidEmails",
        client
          .getInvalidEmails({ email })
          .then((r) => (r.length ? [{ list: "invalidEmails" }] : [])),
      ),
    );
  }
  if (wanted.has("globalSuppression")) {
    checks.push(
      settle(
        "globalSuppression",
        client
          .checkGlobalSuppression(email)
          .then((r) => (r ? [{ list: "globalSuppression" }] : [])),
      ),
    );
  }
  if (wanted.has("unsubscribeGroups")) {
    checks.push(
      settle(
        "unsubscribeGroups",
        client.getUnsubscribedGroups(email).then((groups) =>
          groups.map((g) => ({
            list: "unsubscribeGroups" as const,
            groupId: g.id,
            groupName: g.name,
          })),
        ),
      ),
    );
  }

  const errors: DiagnoseSourceError[] = [];
  const actions: PlannedAction[] = [];
  for (const result of await Promise.all(checks)) {
    actions.push(...valueOr(result, [], errors));
  }
  return { actions, errors };
}

async function performRemoval(
  client: SendgridClient,
  email: string,
  action: PlannedAction,
): Promise<void> {
  switch (action.list) {
    case "blocks":
      return client.deleteBlock(email);
    case "bounces":
      return client.deleteBounce(email);
    case "spamReports":
      return client.deleteSpamReport(email);
    case "invalidEmails":
      return client.deleteInvalidEmail(email);
    case "globalSuppression":
      return client.deleteGlobalSuppression(email);
    case "unsubscribeGroups":
      if (action.groupId === undefined) {
        throw new SendgridError({
          code: "E_VALIDATION",
          message: "unsubscribeGroups removal requires a groupId",
        });
      }
      return client.deleteUnsubscribeGroupSuppression(action.groupId, email);
  }
}
