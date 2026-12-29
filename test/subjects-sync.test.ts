import test from "node:test";
import assert from "node:assert/strict";
import { inspectSubjectLinks } from "../src/subjects-sync.ts";

test("subject-link inspection only suggests links and never writes ED subjects into Lumaris", async () => {
  const originalFetch = globalThis.fetch;
  const sqlCalls: string[] = [];
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = String(input);
    if (url.endsWith("/d1/database?per_page=100")) {
      return Response.json({ success: true, result: [{ name: "subjects_data", uuid: "subject-db" }] });
    }
    if (url.endsWith("/d1/database/subject-db/query")) {
      const request = JSON.parse(init.body || "{}");
      sqlCalls.push(request.sql);
      return Response.json({ success: true, result: [{ results: [{
        subject_id: 7,
        subject_name: "Mathématiques",
        ed_subject_id: null,
        ed_subject_code: null,
        ed_subject_name: null,
      }] }] });
    }
    throw new Error(`Unexpected request: ${url}`);
  }) as typeof fetch;

  try {
    const result = await inspectSubjectLinks({
      token: "fixture-token",
      accountId: "fixture-account",
      edFetch: async () => Response.json({ ok: true, subjects: [
        { id: 42, code: "MAT", name: "Mathématiques" },
        { id: 43, code: "PHY", name: "Physique" },
      ] }),
    });

    assert.equal(result.ok, true);
    assert.equal(result.link_candidates.length, 2);
    assert.equal(result.link_candidates[0].suggested_subject_id, 7);
    assert.equal(result.link_candidates[1].suggested_subject_id, null);
    assert.equal(sqlCalls.length, 1);
    assert.match(sqlCalls[0], /^SELECT /i);
    assert.doesNotMatch(sqlCalls.join("\n"), /\b(?:INSERT|UPDATE|DELETE)\b/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
