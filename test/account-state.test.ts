import test from "node:test";
import assert from "node:assert/strict";
import { isStopped } from "../src/account-state.ts";

const cf = { token: "token", accountId: "account" };

function d1Fetch(rows: Array<{ name: string; value: string }> = [], failQuery = false) {
  return async (_url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (String(_url).endsWith("?name=settings")) {
      return Response.json({ success: true, result: [{ name: "settings", uuid: "settings-db" }] });
    }
    if (failQuery && body?.sql?.startsWith("SELECT")) return Response.json({ success: false, errors: [{ message: "unavailable" }] }, { status: 503 });
    return Response.json({ success: true, result: [{ results: body?.sql?.startsWith("SELECT") ? rows : [] }] });
  };
}

test("an accessible settings database with no stop flag is not stopped", async () => {
  assert.equal(await isStopped({ ...cf, fetchImpl: d1Fetch() }), false);
});

test("an explicit emergency stop is read as stopped", async () => {
  assert.equal(await isStopped({ ...cf, fetchImpl: d1Fetch([{ name: "stopped", value: "1" }]) }), true);
});

test("an unavailable settings database rejects instead of failing open", async () => {
  await assert.rejects(isStopped({ ...cf, fetchImpl: d1Fetch([], true) }), /Cloudflare answered 503/);
});
