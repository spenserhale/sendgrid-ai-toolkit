import { describe, expect, it } from "vite-plus/test";
import { resolveConfig } from "../src/node/index.js";
import { SendgridError } from "../src/errors.js";
import { DEFAULT_BASE_URL, DEFAULT_TIMEOUT_MS } from "../src/types.js";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
    return undefined;
  } catch (err) {
    return err instanceof SendgridError ? err.code : "not-a-sendgrid-error";
  }
}

describe("resolveConfig", () => {
  it("throws E_CONFIG when no key is available", () => {
    expect(codeOf(() => resolveConfig({}, {}))).toBe("E_CONFIG");
  });

  it("reads key, base URL and timeout from env", () => {
    expect(
      resolveConfig(
        {},
        {
          SENDGRID_API_KEY: "SG.x",
          SENDGRID_BASE_URL: "https://eu.test",
          SENDGRID_TIMEOUT_MS: "5000",
        },
      ),
    ).toEqual({ apiKey: "SG.x", baseUrl: "https://eu.test", timeoutMs: 5000 });
  });

  it("applies defaults and lets overrides win", () => {
    expect(resolveConfig({ apiKey: "SG.o" }, {})).toEqual({
      apiKey: "SG.o",
      baseUrl: DEFAULT_BASE_URL,
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });
  });

  it("rejects a malformed timeout", () => {
    expect(
      codeOf(() => resolveConfig({}, { SENDGRID_API_KEY: "SG.x", SENDGRID_TIMEOUT_MS: "soon" })),
    ).toBe("E_CONFIG");
  });
});
