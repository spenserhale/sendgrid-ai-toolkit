import { readFileSync } from "node:fs";
import { SendgridError as SdkError } from "@sendgrid-toolkit/sdk";
import { afterEach, expect, it } from "vite-plus/test";
import { mockFetch, type MockFetchHandle } from "../../sdk/tests/helpers/mock-fetch.js";
import { SendgridClient, SendgridError } from "../src/index.js";

let fetchMock: MockFetchHandle | undefined;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = undefined;
});

it("shares one SendgridError class with sdk", async () => {
  expect(SendgridError).toBe(SdkError);
  fetchMock = mockFetch({ status: 401, body: { errors: [{ message: "bad key" }] } });
  const client = new SendgridClient({ apiKey: "SG.x" });
  await expect(client.getBlocks()).rejects.toBeInstanceOf(SendgridError);
});

it("is versioned in lockstep with sdk", () => {
  const version = (path: string): string =>
    JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")).version;
  expect(version("../package.json")).toBe(version("../../sdk/package.json"));
});
