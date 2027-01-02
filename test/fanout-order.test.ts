import test from "node:test";
import assert from "node:assert/strict";
import { fanOutInDependencyOrder, fanoutFailure } from "../src/fanout.ts";
import { orderSecurityWorkers } from "../src/worker-updater.ts";

test("security is deployed before authentication, MEGA and its account proxy", () => {
  const targets = ["main-client-worker", "mega-client-worker", "ed-client-worker", "authentication-client-worker", "security-client-worker"]
    .map((name) => ({ name }));
  assert.deepEqual(orderSecurityWorkers(targets).map(({ name }) => name), [
    "security-client-worker", "authentication-client-worker", "mega-client-worker", "main-client-worker", "ed-client-worker",
  ]);
});

test("D1 sync finishes before worker deployment without changing user subjects", async () => {
  const calls: string[] = [];
  const report = await fanOutInDependencyOrder(async (path) => {
    calls.push(`${path}:start`);
    if (path === "/storage") await new Promise((resolve) => setTimeout(resolve, 5));
    calls.push(`${path}:end`);
    return path === "/workers" ? [{ status: "ok" }] : {};
  });

  assert.deepEqual(calls.slice(0, 2), ["/storage:start", "/storage:end"]);
  assert.ok(calls.indexOf("/workers:start") > calls.indexOf("/storage:end"));
  assert.deepEqual(calls.filter((entry) => entry.endsWith(":start")).map((entry) => entry.slice(0, -6)), ["/storage", "/gateway", "/workers"]);
  assert.deepEqual(Object.keys(report), ["storage", "ai_gateways", "workers"]);
});

test("worker deployment is skipped if D1 schema sync fails", async () => {
  const calls: string[] = [];
  const report = await fanOutInDependencyOrder(async (path) => {
    calls.push(path);
    return path === "/storage" ? { errors: ["school_data: failed"] } : {};
  });

  assert.deepEqual(calls, ["/storage", "/gateway"]);
  assert.match(report.workers.error, /D1 schema sync failed/);
  assert.equal(report.subjects, undefined);
  assert.match(fanoutFailure(report.storage) || "", /school_data: failed/);
});

test("failed worker deployment ends the fanout without a subject reconciliation", async () => {
  const calls: string[] = [];
  const report = await fanOutInDependencyOrder(async (path) => {
    calls.push(path);
    return path === "/workers" ? [{ status: "error", error: "deployment failed" }] : {};
  });

  assert.deepEqual(calls, ["/storage", "/gateway", "/workers"]);
  assert.equal(report.subjects, undefined);
});
