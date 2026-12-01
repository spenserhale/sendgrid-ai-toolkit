import { expect, it } from "vite-plus/test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveConfiguredOutput } from "@sendgrid-toolkit/sdk/node";
it("reads output from nearest dotenv without mutating env", () => {
  const cwd = mkdtempSync(join(tmpdir(), "sendgrid-output-"));
  try {
    writeFileSync(join(cwd, ".env"), "SENDGRID_OUTPUT=toon");
    expect(resolveConfiguredOutput({ env: {}, cwd, configFile: null })).toBe("toon");
    expect(
      resolveConfiguredOutput({ env: { SENDGRID_OUTPUT: "json" }, cwd, configFile: null }),
    ).toBe("json");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
