import { buildActivityQuery, DEFAULT_ACTIVITY_DAYS } from "./activity.js";
import type { SendgridClient } from "./client.js";
import { settle, valueOr } from "./settle.js";
import type { Diagnosis, DiagnoseSourceError, EmailMessage, SuppressionList } from "./types.js";

const DELIVERED_STATUSES = new Set(["delivered", "processed"]);

export interface DiagnoseEmailOptions {
  /** Email Activity look-back window in days (default 30; 0 = unbounded, slow). */
  days?: number;
}

/**
 * Diagnose delivery issues for an email address with one client.
 * Checks: email activity, blocks, bounces, spam reports, invalid emails,
 * global suppression, and unsubscribe-group suppressions.
 *
 * A source that fails is recorded in `errors` (not silently treated as empty)
 * so "no data" and "could not check" stay distinguishable.
 */
export async function diagnoseEmail(
  client: SendgridClient,
  email: string,
  options: DiagnoseEmailOptions = {},
): Promise<Diagnosis> {
  const days = options.days ?? DEFAULT_ACTIVITY_DAYS;
  const activityQuery = buildActivityQuery({ toEmail: email, days });
  const [messagesR, blocksR, bouncesR, spamR, invalidR, globalR, groupsR] = await Promise.all([
    settle("messages", client.getMessages(activityQuery)),
    settle("blocks", client.getBlocks({ email })),
    settle("bounces", client.getBounces({ email })),
    settle("spamReports", client.getSpamReports({ email })),
    settle("invalidEmails", client.getInvalidEmails({ email })),
    settle("globalSuppression", client.checkGlobalSuppression(email)),
    settle("unsubscribeGroups", client.getUnsubscribedGroups(email)),
  ]);

  const errors: DiagnoseSourceError[] = [];
  const messages = await enrichFailedMessages(client, valueOr(messagesR, [], errors));
  const blocks = valueOr(blocksR, [], errors);
  const bounces = valueOr(bouncesR, [], errors);
  const spamReports = valueOr(spamR, [], errors);
  const invalidEmails = valueOr(invalidR, [], errors);
  const globalSuppression = valueOr(globalR, null, errors);
  const unsubscribeGroups = valueOr(groupsR, [], errors);

  const suppressedIn: SuppressionList[] = [];
  if (blocks.length) suppressedIn.push("blocks");
  if (bounces.length) suppressedIn.push("bounces");
  if (spamReports.length) suppressedIn.push("spamReports");
  if (invalidEmails.length) suppressedIn.push("invalidEmails");
  if (globalSuppression) suppressedIn.push("globalSuppression");
  if (unsubscribeGroups.length) suppressedIn.push("unsubscribeGroups");

  return {
    messages,
    blocks,
    bounces,
    spamReports,
    invalidEmails,
    globalSuppression,
    unsubscribeGroups,
    errors,
    summary: {
      suppressed: suppressedIn.length > 0,
      suppressedIn,
      messagesAvailable: messagesR.ok,
      messageCount: messages.length,
      failedMessageCount: messages.filter((m) => !DELIVERED_STATUSES.has(m.status ?? "")).length,
    },
  };
}

/**
 * For non-delivered messages, fetch the detail to pull the failure reason from
 * the events array. Runs in parallel; a failed detail lookup leaves the message as-is.
 */
async function enrichFailedMessages(
  client: SendgridClient,
  messages: EmailMessage[],
): Promise<EmailMessage[]> {
  const failed = messages
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => !DELIVERED_STATUSES.has(m.status ?? "") && m.msg_id && !m.reason);
  if (failed.length === 0) return messages;

  const details = await Promise.allSettled(
    failed.map(({ m }) => client.getMessageDetail(m.msg_id!)),
  );

  const enriched = [...messages];
  details.forEach((detail, i) => {
    if (detail.status !== "fulfilled") return;
    const reason = detail.value.events?.find((e) => e.reason)?.reason;
    if (!reason) return;
    const idx = failed[i]!.i;
    enriched[idx] = { ...enriched[idx]!, reason };
  });
  return enriched;
}
