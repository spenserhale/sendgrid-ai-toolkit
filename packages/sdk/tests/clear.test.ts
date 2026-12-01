import { afterEach, expect, it } from "vite-plus/test";
import { clearSuppressions } from "../src/clear.js";
import { SendgridClient } from "../src/client.js";
import { mockFetch, type MockFetchHandle } from "./helpers/mock-fetch.js";

let fetchMock: MockFetchHandle | undefined;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = undefined;
});

const client = new SendgridClient({ apiKey: "SG.x", baseUrl: "https://one.test" });

/** On the bounce list and in unsubscribe group 9; every other list is clean. */
function routes(m: MockFetchHandle) {
  m.route("/v3/suppression/blocks", { body: [] }, "GET");
  m.route(
    "/v3/suppression/bounces",
    { body: [{ email: "x@y.com", created: 1, reason: "r" }] },
    "GET",
  );
  m.route("/v3/suppression/spam_reports", { body: [] }, "GET");
  m.route("/v3/suppression/invalid_emails", { body: [] }, "GET");
  m.route("/v3/asm/suppressions/global/", { body: {} }, "GET");
  m.route(
    /\/v3\/asm\/suppressions\/[^/]+$/,
    { body: { suppressions: [{ id: 9, name: "News", suppressed: true }] } },
    "GET",
  );
  m.route("/v3/suppression/bounces/", { status: 204 }, "DELETE");
  m.route("/v3/asm/groups/9/suppressions/", { status: 204 }, "DELETE");
}

function deletedPaths(m: MockFetchHandle): string[] {
  return m.calls.filter((c) => c.method === "DELETE").map((c) => new URL(c.url).pathname);
}

it("dry run reports would_remove and sends no DELETE", async () => {
  fetchMock = mockFetch();
  routes(fetchMock);

  const result = await clearSuppressions(client, "x@y.com", { dryRun: true });

  expect(result).toEqual({
    actions: [
      { list: "bounces", status: "would_remove" },
      { list: "unsubscribeGroups", groupId: 9, groupName: "News", status: "would_remove" },
    ],
    errors: [],
  });
  expect(deletedPaths(fetchMock)).toEqual([]);
});

it("deletes only from the lists the address is on", async () => {
  fetchMock = mockFetch();
  routes(fetchMock);

  const result = await clearSuppressions(client, "x@y.com");

  expect(result.actions.map((a) => [a.list, a.status])).toEqual([
    ["bounces", "removed"],
    ["unsubscribeGroups", "removed"],
  ]);
  expect(deletedPaths(fetchMock)).toEqual([
    "/v3/suppression/bounces/x%40y.com",
    "/v3/asm/groups/9/suppressions/x%40y.com",
  ]);
});

it("checks only the requested lists", async () => {
  fetchMock = mockFetch();
  routes(fetchMock);

  await clearSuppressions(client, "x@y.com", { lists: ["bounces"], dryRun: true });

  expect(fetchMock.calls.map((c) => new URL(c.url).pathname)).toEqual(["/v3/suppression/bounces"]);
});

it("attempts nothing on a list it could not check", async () => {
  fetchMock = mockFetch();
  fetchMock.route(
    "/v3/suppression/bounces",
    { status: 403, body: { errors: [{ message: "no" }] } },
    "GET",
  );

  const result = await clearSuppressions(client, "x@y.com", { lists: ["bounces"] });

  expect(result.actions).toEqual([]);
  expect(result.errors).toMatchObject([{ source: "bounces", error: { code: "E_AUTH" } }]);
  expect(deletedPaths(fetchMock)).toEqual([]);
});

it("decides dry run when called, not when the lookups finish", async () => {
  fetchMock = mockFetch();
  routes(fetchMock);
  const options = { dryRun: true };

  const pending = clearSuppressions(client, "x@y.com", options);
  options.dryRun = false;
  const result = await pending;

  expect(result.actions.map((a) => a.status)).toEqual(["would_remove", "would_remove"]);
  expect(deletedPaths(fetchMock)).toEqual([]);
});

it("checks and deletes nothing when given an empty list selection", async () => {
  fetchMock = mockFetch();
  routes(fetchMock);

  const result = await clearSuppressions(client, "x@y.com", { lists: [] });

  expect(result).toEqual({ actions: [], errors: [] });
  expect(fetchMock.calls).toEqual([]);
});
