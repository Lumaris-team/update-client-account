import test from "node:test";
import assert from "node:assert/strict";
import { workerRequestAnalytics } from "../src/worker-analytics.ts";

test("worker analytics aggregates the last 30 UTC days and supplies one account-wide limit", async () => {
  const now = new Date("2026-12-29T12:00:00.000Z");
  const result = await workerRequestAnalytics({ CLOUDFLARE_ACCOUNT_ID: "account", CLOUDFLARE_ACCOUNT_TOKEN: "token" }, now,
    async (_input, init) => {
      const payload = JSON.parse(String(init?.body || "{}"));
      assert.match(payload.query, /workersInvocationsAdaptive/);
      assert.equal(payload.variables.accountTag, "account");
      return Response.json({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [
        { dimensions: { date: "2026-12-28T00:00:00.000Z" }, sum: { requests: 14, errors: 1 } },
        { dimensions: { date: "2026-12-29T00:00:00.000Z" }, sum: { requests: 6, errors: 2 } },
      ] }] } } });
    });

  assert.equal(result.available, true);
  assert.equal(result.daily.length, 30);
  assert.equal(result.requests30d, 20);
  assert.equal(result.errors30d, 3);
  assert.equal(result.requestsToday, 6);
  assert.equal(result.dailyLimitReference, 100_000);
  assert.equal(result.limitScope, "account");
  assert.equal(result.daily[28].requests, 14);
  assert.equal(result.daily[29].requests, 6);
});

test("worker analytics reports missing analytics credentials without exposing secrets", async () => {
  const result = await workerRequestAnalytics({ CLOUDFLARE_ACCOUNT_ID: "account" }, new Date("2026-12-29T12:00:00.000Z"));
  assert.equal(result.available, false);
  assert.equal(result.reason, "analytics_credentials_missing");
  assert.equal("token" in result, false);
});
