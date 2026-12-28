import test from "node:test";
import assert from "node:assert/strict";
import schema from "../src/database/schema.ts";
import { syncDatabases, verifyDatabases } from "../src/database-updater.ts";

test("declared D1 indexes are created and then verified by name, columns, and uniqueness", async () => {
  const originalFetch = globalThis.fetch;
  const created: Array<{ name: string; columns: string[]; unique: boolean }> = [];
  const chapter: any = schema.databases
    .find((database) => database.name === "subjects_data")!.tables
    .find((table) => table.name === "chapters")!;

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (url.endsWith("/accounts/account/d1/database?per_page=100")) {
      return Response.json({ success: true, result: [{ name: "subjects_data", uuid: "db-id" }] });
    }
    const payload = JSON.parse(String(init?.body || "{}"));
    const sql = String(payload.sql || "");
    let results: any[] = [];
    if (sql.includes("pragma_table_info")) {
      results = chapter.columns.map((column) => ({ name: column.name, notnull: 0, pk: 0 }));
    } else if (sql.includes("pragma_index_list")) {
      results = created.map((index) => ({ name: index.name, is_unique: index.unique ? 1 : 0 }));
    } else if (sql.includes("pragma_index_info")) {
      const index = created.find((candidate) => candidate.name === payload.params?.[0]);
      results = (index?.columns || []).map((name) => ({ name }));
    } else if (sql.startsWith("CREATE ")) {
      const match = sql.match(/^CREATE (UNIQUE )?INDEX IF NOT EXISTS "([^"]+)" ON "([^"]+)" \((.+)\)$/);
      assert.ok(match, `unexpected index SQL: ${sql}`);
      created.push({
        unique: Boolean(match[1]),
        name: match[2],
        columns: match[4].split(", ").map((column) => column.replaceAll('"', "")),
      });
    } else {
      assert.fail(`unexpected D1 SQL: ${sql}`);
    }
    return Response.json({ success: true, result: [{ results }] });
  }) as typeof fetch;

  try {
    const synced = await syncDatabases({ token: "token", accountId: "account", onlyDb: "subjects_data", onlyTable: "chapters" });
    assert.deepEqual(synced.errors, []);
    assert.deepEqual(synced.indexes_created, chapter.indexes.map((index) => `chapters.${index.name}`));
    assert.equal(created.length, chapter.indexes.length);

    const verified = await verifyDatabases({ token: "token", accountId: "account", onlyDb: "subjects_data", onlyTable: "chapters" });
    assert.deepEqual(verified.missing_indexes, []);
    assert.deepEqual(verified.mismatched_indexes, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("explicit table replacement drops the stale target and renames the data-bearing source", async () => {
  const originalFetch = globalThis.fetch;
  const chapter = schema.databases
    .find((database) => database.name === "school_data")!.tables
    .find((table) => table.name === "ed_homeworks") as any;
  const tables = new Set(["ed_homeworks", "homeworks"]);
  const columns = new Map<string, string[]>([
    ["ed_homeworks", ["homework_id", "ed_homework_id"]],
    ["homeworks", chapter.columns.map((column: any) => column.name)],
  ]);
  const indexes = new Map<string, { table: string; columns: string[]; unique: boolean }>([
    ["idx_homeworks_deleted", { table: "homeworks", columns: ["deleted"], unique: false }],
    ["idx_homeworks_date", { table: "homeworks", columns: ["date"], unique: false }],
  ]);
  const sqlLog: string[] = [];

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (url.endsWith("/accounts/account/d1/database?per_page=100")) {
      return Response.json({ success: true, result: [{ name: "school_data", uuid: "db-id" }] });
    }
    const payload = JSON.parse(String(init?.body || "{}"));
    const sql = String(payload.sql || "");
    sqlLog.push(sql);
    let results: any[] = [];
    if (sql.includes("pragma_table_info")) {
      const name = sql.match(/pragma_table_info\('([^']+)'\)/)?.[1];
      results = tables.has(name) ? (columns.get(name) || []).map((column) => ({ name: column })) : [];
    } else if (sql.includes("pragma_index_list")) {
      results = [...indexes].filter(([, index]) => index.table === payload.params?.[0])
        .map(([name, index]) => ({ name, is_unique: index.unique ? 1 : 0 }));
    } else if (sql.includes("pragma_index_info")) {
      results = (indexes.get(payload.params?.[0])?.columns || []).map((name) => ({ name }));
    } else if (sql.startsWith("DROP TABLE ")) {
      const name = sql.match(/^DROP TABLE "([^"]+)"$/)?.[1];
      assert.ok(name && tables.has(name), `unexpected table drop: ${sql}`);
      tables.delete(name);
    } else if (sql.startsWith("DROP INDEX IF EXISTS ")) {
      const name = sql.match(/^DROP INDEX IF EXISTS "([^"]+)"$/)?.[1];
      assert.ok(name, `unexpected index drop: ${sql}`);
      indexes.delete(name);
    } else if (sql.startsWith("ALTER TABLE ")) {
      const match = sql.match(/^ALTER TABLE "([^"]+)" RENAME TO "([^"]+)"$/);
      assert.ok(match, `unexpected table alteration: ${sql}`);
      assert.ok(tables.has(match[1]) && !tables.has(match[2]));
      tables.delete(match[1]);
      tables.add(match[2]);
      columns.set(match[2], columns.get(match[1]) || []);
      columns.delete(match[1]);
    } else if (sql.startsWith("CREATE ")) {
      const match = sql.match(/^CREATE (UNIQUE )?INDEX IF NOT EXISTS "([^"]+)" ON "([^"]+)" \((.+)\)$/);
      assert.ok(match, `unexpected index SQL: ${sql}`);
      indexes.set(match[2], {
        table: match[3],
        columns: match[4].split(", ").map((column: string) => column.replaceAll('"', "")),
        unique: Boolean(match[1]),
      });
    } else {
      assert.fail(`unexpected D1 SQL: ${sql}`);
    }
    return Response.json({ success: true, result: [{ results }] });
  }) as typeof fetch;

  try {
    const synced = await syncDatabases({ token: "token", accountId: "account", onlyDb: "school_data", onlyTable: "ed_homeworks" });
    assert.deepEqual(synced.errors, []);
    assert.deepEqual(synced.tables_replaced, ["ed_homeworks"]);
    assert.deepEqual(synced.tables_renamed, ["homeworks → ed_homeworks"]);
    assert.deepEqual([...tables], ["ed_homeworks"]);
    assert.ok(sqlLog.indexOf('DROP TABLE "ed_homeworks"') < sqlLog.indexOf('ALTER TABLE "homeworks" RENAME TO "ed_homeworks"'));
    assert.equal(indexes.has("idx_homeworks_deleted"), false);
    assert.equal(indexes.has("idx_homeworks_date"), false);
    assert.equal(indexes.has("idx_ed_homeworks_deleted"), true);
    assert.equal(indexes.has("idx_ed_homeworks_date"), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
