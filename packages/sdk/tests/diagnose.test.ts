import { afterEach, expect, it } from "vite-plus/test";
import { SendgridClient } from "../src/client.js";
import { diagnoseEmail } from "../src/diagnose.js";
import { mockFetch, type MockFetchHandle } from "./helpers/mock-fetch.js";

let fetchMock: MockFetchHandle | undefined;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = undefined;
});

const client = new SendgridClient({ apiKey: "SG.x", baseUrl: "https://one.test" });

/** Every list is clean except bounces; Email Activity answers with `messages`. */
function routes(m: MockFetchHandle, messages: { status?: number; body: unknown }) {
  m.route("/v3/messages", messages, "GET");
  m.route("/v3/suppression/blocks", { body: [] }, "GET");
  m.route(
    "/v3/suppression/bounces",
    { body: [{ email: "x@y.com", created: 1, reason: "550" }] },
    "GET",
  );
  m.route("/v3/suppression/spam_reports", { body: [] }, "GET");
  m.route("/v3/suppression/invalid_emails", { body: [] }, "GET");
  m.route("/v3/asm/suppressions/global/", { body: {} }, "GET");
  m.route(/\/v3\/asm\/suppressions\/[^/]+$/, { body: { suppressions: [] } }, "GET");
}

it("returns one client's diagnosis without an account wrapper", async () => {
  fetchMock = mockFetch();
  routes(fetchMock, { body: { messages: [{ msg_id: "m0", status: "delivered" }] } });

  const diagnosis = await diagnoseEmail(client, "x@y.com", { days: 7 });

  expect(diagnosis.bounces).toHaveLength(1);
  expect(diagnosis.errors).toEqual([]);
  expect(diagnosis.summary).toEqual({
    suppressed: true,
    suppressedIn: ["bounces"],
    messagesAvailable: true,
    messageCount: 1,
    failedMessageCount: 0,
  });
});

it.each([
  ["30 days by default", {}, 30],
  ["the requested days", { days: 7 }, 7],
])("bounds the activity query to %s", async (_label, options, days) => {
  fetchMock = mockFetch();
  routes(fetchMock, { body: { messages: [] } });

  await diagnoseEmail(client, "x@y.com", options);

  const call = fetchMock.calls.find((c) => c.url.includes("/v3/messages?"));
  const query = new URL(call!.url).searchParams.get("query")!;
  const [start, end] = [...query.matchAll(/TIMESTAMP "([^"]+)"/g)].map((m) => Date.parse(m[1]!));
  expect(end! - start!).toBe(days * 86_400_000);
});

it("checks every suppression source", async () => {
  fetchMock = mockFetch();
  const row = { email: "x@y.com", created: 1, reason: "r" };
  fetchMock.route("/v3/messages", { body: { messages: [] } }, "GET");
  for (const list of ["blocks", "bounces", "spam_reports", "invalid_emails"]) {
    fetchMock.route(`/v3/suppression/${list}`, { body: [row] }, "GET");
  }
  fetchMock.route("/v3/asm/suppressions/global/", { body: { recipient_email: "x@y.com" } }, "GET");
  fetchMock.route(
    /\/v3\/asm\/suppressions\/[^/]+$/,
    { body: { suppressions: [{ id: 9, name: "News", suppressed: true }] } },
    "GET",
  );

  const diagnosis = await diagnoseEmail(client, "x@y.com");

  expect(diagnosis.errors).toEqual([]);
  expect(diagnosis.summary.suppressedIn).toEqual([
    "blocks",
    "bounces",
    "spamReports",
    "invalidEmails",
    "globalSuppression",
    "unsubscribeGroups",
  ]);
});

it("records a failed source as an error, not as empty", async () => {
  fetchMock = mockFetch();
  routes(fetchMock, { status: 403, body: { errors: [{ message: "access forbidden" }] } });

  const diagnosis = await diagnoseEmail(client, "x@y.com");

  expect(diagnosis.messages).toEqual([]);
  expect(diagnosis.summary.messagesAvailable).toBe(false);
  expect(diagnosis.errors).toHaveLength(1);
  expect(diagnosis.errors[0]).toMatchObject({
    source: "messages",
    error: { code: "E_AUTH", statusCode: 403 },
  });
});
