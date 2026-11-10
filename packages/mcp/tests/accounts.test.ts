import { expect, it } from "vite-plus/test";
import { listAccountStatus } from "../src/tools/accounts.js";
it("lists configured accounts with injected store and no secrets", async () => {
  const result = await listAccountStatus({
    env: {},
    cwd: "/tmp",
    configFile: null,
    secretStore: {
      description: "memory",
      get: async (key) =>
        key === "SENDGRID_ACCOUNTS" ? '[{"name":"brand","apiKey":"secret"}]' : null,
      set: async () => {},
      delete: async () => false,
    },
  });
  expect(result.accounts).toEqual([{ name: "brand" }]);
  expect(result.keychain.status).toBe("ok");
  expect(JSON.stringify(result)).not.toContain("secret");
});
