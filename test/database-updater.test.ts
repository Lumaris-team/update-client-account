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

test("customization seed defaults are reconciled exactly without replacing active preferences", async () => {
  const originalFetch = globalThis.fetch;
  const database = schema.databases.find((item) => item.name === "settings")!;
  const customization = database.tables.find((item) => item.name === "customization") as any;
  const rows = new Map<string, Record<string, unknown>>([
    ["gradient_style", {
      setting: "gradient_style", default_light: "linear", default_dark: "radial",
      active: "radial", preferences: "custom", older_choice: "linear",
    }],
  ]);
  const queries: string[] = [];

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (url.endsWith("/accounts/account/d1/database?per_page=100")) {
      return Response.json({ success: true, result: [{ name: "settings", uuid: "db-id" }] });
    }
    const payload = JSON.parse(String(init?.body || "{}"));
    const sql = String(payload.sql || "");
    queries.push(sql);
    let results: any[] = [];
    if (sql.includes("pragma_table_info")) {
      results = customization.columns.map((column: any) => ({
        name: column.name,
        notnull: column.nullable === false ? 1 : 0,
        pk: column.name === "setting" ? 1 : 0,
      }));
    } else if (sql.includes("pragma_index_list")) {
      results = [];
    } else if (sql.startsWith("SELECT ") && sql.includes('FROM "customization"')) {
      const setting = String(payload.params?.[0] ?? "");
      const row = rows.get(setting);
      if (row) {
        const selected = sql.slice("SELECT ".length, sql.indexOf(' FROM "customization"'))
          .split(", ").map((column: string) => column.replaceAll('"', ""));
        results = [Object.fromEntries(selected.map((column: string) => [column, row[column]]))];
      }
    } else if (sql.startsWith("UPDATE \"customization\" SET ")) {
      const setPart = sql.match(/^UPDATE "customization" SET (.+) WHERE "setting" = \?$/)?.[1];
      assert.ok(setPart, `unexpected update SQL: ${sql}`);
      const columns = setPart.split(", ").map((part: string) => part.match(/^"([^"]+)" = \?$/)?.[1]);
      const setting = String(payload.params?.[columns.length] ?? "");
      const row = rows.get(setting);
      assert.ok(row, `update target is missing: ${setting}`);
      columns.forEach((column: string, index: number) => { row[column] = payload.params[index]; });
    } else if (sql.startsWith("INSERT OR IGNORE INTO \"customization\"")) {
      const columns = sql.match(/^INSERT OR IGNORE INTO "customization" \((.+)\) VALUES/)?.[1]
        .split(", ").map((column: string) => column.replaceAll('"', "")) || [];
      const row = Object.fromEntries(columns.map((column: string, index: number) => [column, payload.params[index]]));
      if (!rows.has(String(row.setting))) rows.set(String(row.setting), row);
    } else {
      assert.fail(`unexpected D1 SQL: ${sql}`);
    }
    return Response.json({ success: true, result: [{ results }] });
  }) as typeof fetch;

  try {
    const gradientStyle = customization.ensure_rows.find((row: any) => row.setting === "gradient_style");
    const color1 = customization.ensure_rows.find((row: any) => row.setting === "color1");
    const color2 = customization.ensure_rows.find((row: any) => row.setting === "color2");
    const color3 = customization.ensure_rows.find((row: any) => row.setting === "color3");
    assert.deepEqual(customization.ensure_rows_update_columns, ["default_light", "default_dark"]);
    assert.deepEqual([gradientStyle.default_light, gradientStyle.default_dark], ["diffuse", "diffuse"]);
    assert.deepEqual([color1.default_dark, color2.default_dark, color3.default_dark], ["#04070F", "#0B2540", "#1B4E8C"]);

    const synced = await syncDatabases({ token: "token", accountId: "account", onlyDb: "settings", onlyTable: "customization" });
    assert.deepEqual(synced.errors, []);
    assert.equal(rows.get("gradient_style")?.default_light, "diffuse");
    assert.equal(rows.get("gradient_style")?.default_dark, "diffuse");
    assert.equal(rows.get("gradient_style")?.active, "radial");
    assert.equal(rows.get("gradient_style")?.preferences, "custom");
    assert.equal(synced.rows_updated.length, 1);
    assert.ok(queries.some((sql) => sql.startsWith('UPDATE "customization" SET')));

    const verified = await verifyDatabases({ token: "token", accountId: "account", onlyDb: "settings", onlyTable: "customization" });
    assert.deepEqual(verified.missing_rows, []);
    assert.deepEqual(verified.mismatched_rows, []);

    rows.get("color2")!.default_dark = "#000000";
    const drift = await verifyDatabases({ token: "token", accountId: "account", onlyDb: "settings", onlyTable: "customization" });
    assert.ok(drift.mismatched_rows.includes("settings.customization(setting=color2).default_dark"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
