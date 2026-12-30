import schema from "./database/schema.ts";

// Declarative D1 reconciler driven by src/database/schema.json.
// Capabilities: create databases, create tables, add columns and indexes,
// rename tables/columns, insert default_rows into empty tables,
// ensure_rows: insert seed rows whose primary key is absent; the optional
// ensure_rows_update_columns list reconciles only explicitly named defaults.
// DROP TABLE is only allowed by an explicit drop_existing_for_rename schema
// instruction, which preserves the renamed source table and replaces the
// named legacy target. No other destructive SQL is generated.

const CF_API = "https://api.cloudflare.com/client/v4";
const IDENT = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const TYPE = /^[A-Za-z][A-Za-z0-9_]*( [A-Za-z][A-Za-z0-9_]*)*$/;

function cfHeaders(token) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  return { Authorization: `Bearer ${token}` };
}

async function cfJson(token, path, options: any = {}) {
  const response = await fetch(`${CF_API}${path}`, {
    ...options,
    headers: { ...cfHeaders(token), ...(options.body ? { "Content-Type": "application/json" } : {}) },
  });
  const body: any = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const msg = (body.errors || []).map((e) => e.message).join("; ") || `HTTP ${response.status}`;
    throw new Error(`Cloudflare API ${path}: ${msg}`);
  }
  return body.result;
}

export async function listDatabases(token, accountId) {
  const result = await cfJson(token, `/accounts/${accountId}/d1/database?per_page=100`);
  return Array.isArray(result) ? result : [];
}

async function createDatabase(token, accountId, name) {
  const result = await cfJson(token, `/accounts/${accountId}/d1/database`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return result;
}

export async function d1Query(token, accountId, databaseId, sql, params = []) {
  const result = await cfJson(
    token,
    `/accounts/${accountId}/d1/database/${databaseId}/query`,
    { method: "POST", body: JSON.stringify({ sql, params }) }
  );
  return result?.[0]?.results || [];
}

const q = (ident) => `"${String(ident).replace(/"/g, '""')}"`;

function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function defaultExpr(col) {
  if (col.default_sql !== undefined && col.default_sql !== null && col.default_sql !== "") {
    const expr = String(col.default_sql);
    // SQLite only accepts expression defaults when parenthesized:
    // DEFAULT datetime('now') is a syntax error, DEFAULT (datetime('now')) works.
    return /[()]/.test(expr) && !/^\(.*\)$/.test(expr) ? `(${expr})` : expr;
  }
  if (col.default !== undefined && col.default !== null) return sqlLiteral(col.default);
  return null;
}

// Column definition for CREATE TABLE — primary_key only meaningful here.
function createColumnDef(col) {
  const parts = [q(col.name)];
  if (col.type) parts.push(col.type);
  if (col.primary_key) {
    parts.push("PRIMARY KEY");
    const dflt = defaultExpr(col);
    if (dflt) parts.push(`DEFAULT ${dflt}`);
    return parts.join(" ");
  }
  const dflt = defaultExpr(col);
  if (col.nullable === false) {
    parts.push("NOT NULL");
    if (dflt) parts.push(`DEFAULT ${dflt}`);
  } else if (dflt) {
    parts.push(`DEFAULT ${dflt}`);
  }
  return parts.join(" ");
}

// Column definition for ALTER TABLE ADD COLUMN.
// SQLite forbids adding a NOT NULL column without a non-null default and
// forbids adding a PRIMARY KEY — degrade gracefully instead of failing.
function alterColumnDef(col, warnings) {
  const parts = [q(col.name)];
  if (col.type) parts.push(col.type);
  const dflt = defaultExpr(col);
  if (col.nullable === false) {
    if (dflt) {
      parts.push("NOT NULL", `DEFAULT ${dflt}`);
    } else {
      warnings.push(`colonne ${col.name}: NOT NULL sans DEFAULT impossible en ALTER — ajoutée nullable`);
    }
  } else if (dflt) {
    parts.push(`DEFAULT ${dflt}`);
  }
  return parts.join(" ");
}

function resolveColumns(table, definitions) {
  if (Array.isArray(table.columns)) return table.columns;
  if (table.columns_ref && Array.isArray(definitions?.[table.columns_ref])) {
    return definitions[table.columns_ref];
  }
  throw new Error(`Table ${table.name}: ni "columns" ni "columns_ref" valide`);
}

function validateIdentifier(name, kind) {
  if (typeof name !== "string" || !IDENT.test(name)) {
    throw new Error(`Identifiant ${kind} invalide: ${JSON.stringify(name)}`);
  }
}

function validateType(type) {
  if (type === undefined || type === null || type === "") return;
  if (typeof type !== "string" || !TYPE.test(type)) {
    throw new Error(`Type de colonne invalide: ${JSON.stringify(type)}`);
  }
}

function normalizedIndexes(table, columns) {
  if (table.indexes === undefined) return [];
  if (!Array.isArray(table.indexes)) throw new Error(`Table ${table.name}: "indexes" doit être une liste`);
  const declared = new Set(columns.map((col) => col.name));
  for (const index of table.indexes) {
    validateIdentifier(index?.name, "index");
    if (!Array.isArray(index.columns) || index.columns.length === 0) {
      throw new Error(`Index ${index.name}: au moins une colonne est requise`);
    }
    for (const column of index.columns) {
      validateIdentifier(column, `colonne de l’index ${index.name}`);
      if (!declared.has(column)) throw new Error(`Index ${index.name}: colonne ${column} absente du schéma de ${table.name}`);
    }
    if (index.unique !== undefined && typeof index.unique !== "boolean") {
      throw new Error(`Index ${index.name}: "unique" doit être un booléen`);
    }
  }
  return table.indexes;
}

async function tableIndexes(token, accountId, dbId, table) {
  return d1Query(token, accountId, dbId,
    `SELECT name, "unique" AS is_unique FROM pragma_index_list(?)`, [table]);
}

async function indexColumns(token, accountId, dbId, name) {
  const rows = await d1Query(token, accountId, dbId,
    `SELECT name FROM pragma_index_info(?) ORDER BY seqno`, [name]);
  return rows.map((row) => row.name);
}

async function syncIndexes(token, accountId, dbId, table, indexes, entry, globalReport) {
  for (const index of indexes) {
    const live = (await tableIndexes(token, accountId, dbId, table.name))
      .find((item) => item.name === index.name);
    if (live) {
      const liveColumns = await indexColumns(token, accountId, dbId, index.name);
      const liveUnique = Number(live.is_unique) === 1;
      if (liveUnique !== (index.unique === true) || liveColumns.join("\0") !== index.columns.join("\0")) {
        entry.warnings.push(`index ${index.name}: définition distante différente (attendu ${index.unique ? "UNIQUE " : ""}(${index.columns.join(", ")}))`);
      }
      continue;
    }
    const columns = index.columns.map((column) => q(column)).join(", ");
    const unique = index.unique === true ? "UNIQUE " : "";
    await d1Query(token, accountId, dbId,
      `CREATE ${unique}INDEX IF NOT EXISTS ${q(index.name)} ON ${q(table.name)} (${columns})`);
    entry.indexes_created.push(index.name);
    globalReport.indexes_created.push(`${table.name}.${index.name}`);
  }
}

async function tableColumns(token, accountId, dbId, table) {
  // pragma_table_info returns [] for a missing table — doubles as an existence check.
  return d1Query(
    token, accountId, dbId,
    `SELECT name, "notnull", pk FROM pragma_table_info(${sqlLiteral(table)})`
  );
}

async function tableExists(token, accountId, dbId, table) {
  return (await tableColumns(token, accountId, dbId, table)).length > 0;
}

async function syncTable(token, accountId, dbId, table, definitions, globalReport, dbReport) {
  validateIdentifier(table.name, "table");
  const columns = resolveColumns(table, definitions);
  const indexes = normalizedIndexes(table, columns);
  for (const col of columns) {
    validateIdentifier(col.name, "colonne");
    validateType(col.type);
  }
  if (Array.isArray((table as any).primary_key)) {
    for (const pk of (table as any).primary_key) validateIdentifier(pk, "colonne PK");
  }
  if ((table as any).drop_existing_for_rename === true) {
    if (!table.renamed_from || table.renamed_from === table.name) {
      throw new Error(`Table ${table.name}: drop_existing_for_rename requires a different renamed_from table`);
    }
    validateIdentifier(table.renamed_from, "table renommée");
  }
  const dropIndexesAfterRename = (table as any).drop_indexes_after_rename ?? [];
  if (!Array.isArray(dropIndexesAfterRename)) {
    throw new Error(`Table ${table.name}: drop_indexes_after_rename doit être une liste`);
  }
  for (const index of dropIndexesAfterRename) validateIdentifier(index, "index à renommer");

  const entry = { name: table.name, created: false, columns_added: [], columns_renamed: [], indexes_created: [], table_renamed: false, table_replaced: false, rows_inserted: 0, rows_updated: 0, warnings: [] };

  // Single introspection call reused for existence + column diffing.
  let existing = await tableColumns(token, accountId, dbId, table.name);
  let existingNames = new Set(existing.map((r) => r.name));

  // Explicit replacement path: keep the data in `renamed_from`, drop the
  // stale target, then give the source the canonical target name.
  if ((table as any).drop_existing_for_rename === true) {
    validateIdentifier(table.renamed_from, "table renommée");
    if (await tableExists(token, accountId, dbId, table.renamed_from)) {
      if (existing.length > 0) {
        await d1Query(token, accountId, dbId, `DROP TABLE ${q(table.name)}`);
        entry.table_replaced = true;
        globalReport.tables_replaced.push(table.name);
      }
      for (const index of dropIndexesAfterRename) {
        await d1Query(token, accountId, dbId, `DROP INDEX IF EXISTS ${q(index)}`);
      }
      await d1Query(token, accountId, dbId,
        `ALTER TABLE ${q(table.renamed_from)} RENAME TO ${q(table.name)}`);
      entry.table_renamed = true;
      globalReport.tables_renamed.push(`${table.renamed_from} → ${table.name}`);
      existing = await tableColumns(token, accountId, dbId, table.name);
      existingNames = new Set(existing.map((r) => r.name));
    }
  // Simple rename path: old name exists, new doesn't → ALTER TABLE … RENAME TO.
  } else if (table.renamed_from && existing.length === 0) {
    validateIdentifier(table.renamed_from, "table renommée");
    if (await tableExists(token, accountId, dbId, table.renamed_from)) {
      await d1Query(token, accountId, dbId,
        `ALTER TABLE ${q(table.renamed_from)} RENAME TO ${q(table.name)}`);
      entry.table_renamed = true;
      globalReport.tables_renamed.push(`${table.renamed_from} → ${table.name}`);
      existing = await tableColumns(token, accountId, dbId, table.name);
      existingNames = new Set(existing.map((r) => r.name));
    }
  }

  if (existing.length === 0) {
    const defs = columns.map(createColumnDef).join(", ");
    // PK composite : tables[].primary_key = ["a","b"] ajoute une contrainte
    // PRIMARY KEY (a, b) — les colonnes ne portent alors pas PRIMARY KEY.
    const pkCols = Array.isArray((table as any).primary_key) ? (table as any).primary_key : null;
    const createSql = pkCols?.length
      ? `CREATE TABLE IF NOT EXISTS ${q(table.name)} (${defs}, PRIMARY KEY (${pkCols.map((c) => q(c)).join(", ")}))`
      : `CREATE TABLE IF NOT EXISTS ${q(table.name)} (${defs})`;
    await d1Query(token, accountId, dbId, createSql);
    entry.created = true;
    globalReport.tables_created.push(table.name);
  } else {

    // Column renames first so renamed columns aren't re-added.
    for (const col of columns) {
      if (!col.renamed_from || existingNames.has(col.name)) continue;
      validateIdentifier(col.renamed_from, "colonne renommée");
      if (existingNames.has(col.renamed_from)) {
        await d1Query(token, accountId, dbId,
          `ALTER TABLE ${q(table.name)} RENAME COLUMN ${q(col.renamed_from)} TO ${q(col.name)}`);
        existingNames.delete(col.renamed_from);
        existingNames.add(col.name);
        entry.columns_renamed.push(`${col.renamed_from} → ${col.name}`);
      }
    }

    for (const col of columns) {
      if (existingNames.has(col.name)) continue;
      const def = alterColumnDef(col, entry.warnings);
      await d1Query(token, accountId, dbId,
        `ALTER TABLE ${q(table.name)} ADD COLUMN ${def}`);
      existingNames.add(col.name);
      entry.columns_added.push(col.name);
      globalReport.columns_added.push(`${table.name}.${col.name}`);
    }
  }

  // Default rows — only into an empty table (seed semantics, never overwrite).
  if (Array.isArray(table.default_rows) && table.default_rows.length > 0) {
    const countRows = await d1Query(token, accountId, dbId,
      `SELECT COUNT(*) AS c FROM ${q(table.name)}`);
    if (Number(countRows[0]?.c || 0) === 0) {
      const names = columns.map((c) => q(c.name)).join(", ");
      const marks = columns.map(() => "?").join(", ");
      for (const row of table.default_rows) {
        if (!Array.isArray(row) || row.length !== columns.length) {
          entry.warnings.push(`default_row ignorée (longueur ${row?.length} ≠ ${columns.length} colonnes)`);
          continue;
        }
        await d1Query(token, accountId, dbId,
          `INSERT INTO ${q(table.name)} (${names}) VALUES (${marks})`, row);
        entry.rows_inserted += 1;
      }
      if (entry.rows_inserted) globalReport.rows_inserted.push(`${table.name}: ${entry.rows_inserted}`);
    }
  }

  // ensure_rows — lignes semences par PK : absentes → insérées. Une table
  // peut autoriser explicitement la réconciliation de quelques colonnes
  // (par exemple les défauts d'usine), sans toucher aux choix actifs.
  const ensureRows = Array.isArray((table as any).ensure_rows) ? (table as any).ensure_rows : null;
  if (ensureRows?.length) {
    const pkCols = Array.isArray((table as any).primary_key)
      ? (table as any).primary_key
      : columns.filter((c: any) => c.primary_key).map((c: any) => c.name);
    const schemaColNames = new Set(columns.map((c: any) => c.name));
    const existingNames = new Set((await tableColumns(token, accountId, dbId, table.name)).map((r: any) => r.name));
    const rawUpdateColumns = (table as any).ensure_rows_update_columns ?? [];
    if (!Array.isArray(rawUpdateColumns)) {
      entry.warnings.push("ensure_rows_update_columns ignorée (liste attendue)");
    }
    const updateColumns = Array.isArray(rawUpdateColumns)
      ? rawUpdateColumns.filter((column: any) => {
        if (typeof column !== "string" || !schemaColNames.has(column) || pkCols.includes(column)) {
          entry.warnings.push(`ensure_rows_update_columns: colonne ignorée (${String(column)})`);
          return false;
        }
        validateIdentifier(column, "colonne de défaut ensure_rows");
        if (!existingNames.has(column)) {
          entry.warnings.push(`ensure_rows_update_columns: colonne absente en base (${column})`);
          return false;
        }
        return true;
      })
      : [];
    for (const row of ensureRows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        entry.warnings.push("ensure_row ignorée (objet attendu)");
        continue;
      }
      const fields = {};
      for (const [k, v] of Object.entries(row)) {
        if (schemaColNames.has(k)) fields[k] = v;
      }
      if (!Object.keys(fields).length) {
        entry.warnings.push("ensure_row ignorée (aucune colonne connue)");
        continue;
      }
      if (pkCols.length && pkCols.some((c) => fields[c] === undefined || fields[c] === null)) {
        entry.warnings.push(`ensure_row ignorée (PK manquante: ${pkCols.join(",")})`);
        continue;
      }
      // Une PK existante n'est modifiée que pour les colonnes explicitement
      // autorisées par ensure_rows_update_columns et présentes dans la ligne.
      if (pkCols.length) {
        const where = pkCols.map((c) => `${q(c)} = ?`).join(" AND ");
        const rowUpdateColumns = updateColumns.filter((column) => fields[column] !== undefined);
        const selectColumns = [...new Set([...pkCols, ...rowUpdateColumns])];
        const found = await d1Query(token, accountId, dbId,
          `SELECT ${selectColumns.map(q).join(", ")} FROM ${q(table.name)} WHERE ${where} LIMIT 1`,
          pkCols.map((c) => fields[c]));
        if (found.length) {
          const current = found[0];
          const changed = rowUpdateColumns.filter((column) => {
            const before = current[column] ?? null;
            const after = fields[column] ?? null;
            return before !== after && String(before) !== String(after);
          });
          if (changed.length) {
            const set = changed.map((column) => `${q(column)} = ?`).join(", ");
            await d1Query(token, accountId, dbId,
              `UPDATE ${q(table.name)} SET ${set} WHERE ${where}`,
              [...changed.map((column) => fields[column]), ...pkCols.map((column) => fields[column])]);
            entry.rows_updated += 1;
          }
          continue;
        }
      }
      const keys = Object.keys(fields).filter((k) => existingNames.has(k));
      if (!keys.length) {
        entry.warnings.push("ensure_row ignorée (colonnes absentes en base)");
        continue;
      }
      const names = keys.map((k) => q(k)).join(", ");
      const marks = keys.map(() => "?").join(", ");
      await d1Query(token, accountId, dbId,
        `INSERT OR IGNORE INTO ${q(table.name)} (${names}) VALUES (${marks})`,
        keys.map((k) => fields[k]));
      entry.rows_inserted += 1;
    }
    if (entry.rows_inserted) globalReport.rows_inserted.push(`${table.name}: ${entry.rows_inserted} (ensure_rows)`);
    if (entry.rows_updated) globalReport.rows_updated.push(`${table.name}: ${entry.rows_updated} (ensure_rows defaults)`);
  }

  await syncIndexes(token, accountId, dbId, table, indexes, entry, globalReport);

  dbReport.tables.push(entry);
}

/**
 * Flat list of every (database, table) pair declared in schema.json.
 * Used by the chained sync: one table per Worker invocation keeps every
 * run under the Cloudflare subrequest limit.
 */
export function schemaWorkItems() {
  return (schema.databases || []).flatMap((dbSpec: any) =>
    (dbSpec.tables || []).map((table: any) => ({ db: dbSpec.name, table: table.name }))
  );
}

/**
 * Reconcile every database described in schema.json.
 * @param onlyDb    restrict to one database name
 * @param onlyTable restrict to one table inside that database
 * @returns per-database report; never throws for a single DB failure —
 * failures are collected in report.errors.
 */
export async function syncDatabases({ token, accountId, onlyDb, onlyTable }: any = {}) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured");

  const remote = await listDatabases(token, accountId);
  const byName = new Map(remote.map((db) => [db.name, db]));
  const report: any = {
    databases: [], databases_created: [], tables_created: [], tables_renamed: [], tables_replaced: [],
    columns_added: [], indexes_created: [], rows_inserted: [], rows_updated: [], errors: [],
  };

  for (const dbSpec of schema.databases || []) {
    if (onlyDb && dbSpec.name !== onlyDb) continue;
    validateIdentifier(dbSpec.name, "base");
    const dbReport: any = { name: dbSpec.name, uuid: null, created: false, tables: [] };
    report.databases.push(dbReport);
    try {
      let db = byName.get(dbSpec.name);
      if (!db?.uuid) {
        db = await createDatabase(token, accountId, dbSpec.name);
        dbReport.created = true;
        report.databases_created.push(dbSpec.name);
      }
      dbReport.uuid = db.uuid;
      for (const table of dbSpec.tables || []) {
        if (onlyTable && table.name !== onlyTable) continue;
        await syncTable(token, accountId, db.uuid, table, schema.definitions, report, dbReport);
      }
    } catch (error) {
      dbReport.error = error instanceof Error ? error.message : String(error);
      report.errors.push(`${dbSpec.name}: ${dbReport.error}`);
    }
  }
  return report;
}

/**
 * Read-only verification: compares schema.json against the live account.
 * Reports missing databases/tables/columns and columns present remotely but
 * absent from the schema (informational — sync never removes anything).
 */
export async function verifyDatabases({ token, accountId, onlyDb, onlyTable }: any = {}) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured");

  const remote = await listDatabases(token, accountId);
  const byName = new Map(remote.map((db) => [db.name, db]));
  const report: any = { databases: [], missing_databases: [], missing_tables: [], missing_columns: [], extra_columns: [], missing_indexes: [], mismatched_indexes: [], missing_rows: [], mismatched_rows: [], errors: [] };

  for (const dbSpec of schema.databases || []) {
    if (onlyDb && dbSpec.name !== onlyDb) continue;
    const dbReport: any = { name: dbSpec.name, uuid: null, exists: false, tables: [] };
    report.databases.push(dbReport);
    try {
      const db = byName.get(dbSpec.name);
      if (!db?.uuid) {
        dbReport.exists = false;
        report.missing_databases.push(dbSpec.name);
        continue;
      }
      dbReport.uuid = db.uuid;
      dbReport.exists = true;
      for (const table of dbSpec.tables || []) {
        if (onlyTable && table.name !== onlyTable) continue;
        const tReport: any = { name: table.name, exists: false, missing_columns: [], extra_columns: [], missing_indexes: [], mismatched_indexes: [], mismatched_rows: [], warnings: [] };
        dbReport.tables.push(tReport);
        try {
          const columns = resolveColumns(table, schema.definitions);
          const existing = await tableColumns(token, accountId, db.uuid, table.name);
          if (existing.length === 0) {
            report.missing_tables.push(`${dbSpec.name}.${table.name}`);
            continue;
          }
          tReport.exists = true;
          const existingByName = new Map((existing as any[]).map((r: any) => [r.name, r]));
          for (const col of columns) {
            const live = existingByName.get(col.name);
            if (!live) {
              tReport.missing_columns.push(col.name);
              report.missing_columns.push(`${dbSpec.name}.${table.name}.${col.name}`);
            } else if (col.primary_key && !live.pk) {
              tReport.warnings.push(`${col.name}: PRIMARY KEY attendu, absent`);
            }
          }
          const schemaNames = new Set(columns.map((c) => c.name));
          for (const name of existingByName.keys()) {
            if (!schemaNames.has(name)) {
              tReport.extra_columns.push(name);
              report.extra_columns.push(`${dbSpec.name}.${table.name}.${name}`);
            }
          }

          for (const index of normalizedIndexes(table, columns)) {
            const live = (await tableIndexes(token, accountId, db.uuid, table.name))
              .find((item) => item.name === index.name);
            if (!live) {
              tReport.missing_indexes.push(index.name);
              report.missing_indexes.push(`${dbSpec.name}.${table.name}.${index.name}`);
              continue;
            }
            const liveColumns = await indexColumns(token, accountId, db.uuid, index.name);
            if (Number(live.is_unique) !== Number(index.unique === true) || liveColumns.join("\0") !== index.columns.join("\0")) {
              tReport.mismatched_indexes.push(index.name);
              report.mismatched_indexes.push(`${dbSpec.name}.${table.name}.${index.name}`);
            }
          }

          // ensure_rows : signale les lignes semences dont la PK est absente.
          const ensureRows = Array.isArray((table as any).ensure_rows) ? (table as any).ensure_rows : null;
          if (ensureRows?.length) {
            const pkCols = Array.isArray((table as any).primary_key)
              ? (table as any).primary_key
              : columns.filter((c: any) => c.primary_key).map((c: any) => c.name);
            const requestedUpdateColumns = Array.isArray((table as any).ensure_rows_update_columns)
              ? (table as any).ensure_rows_update_columns : [];
            const updateColumns = requestedUpdateColumns.filter((column: any) =>
              typeof column === "string" && columns.some((c: any) => c.name === column) &&
              existingByName.has(column) && !pkCols.includes(column)
            );
            for (const row of ensureRows) {
              if (!row || typeof row !== "object" || Array.isArray(row)) continue;
              if (!pkCols.length || pkCols.some((c) => row[c] === undefined || row[c] === null)) continue;
              const where = pkCols.map((c) => `${q(c)} = ?`).join(" AND ");
              const rowUpdateColumns = updateColumns.filter((column: string) => row[column] !== undefined);
              const selectColumns = [...new Set([...pkCols, ...rowUpdateColumns])];
              const found = await d1Query(token, accountId, db.uuid,
                `SELECT ${selectColumns.map(q).join(", ")} FROM ${q(table.name)} WHERE ${where} LIMIT 1`,
                pkCols.map((c) => row[c]));
              if (!found.length) {
                const label = pkCols.map((c) => `${c}=${row[c]}`).join(",");
                tReport.missing_rows = tReport.missing_rows || [];
                tReport.missing_rows.push(label);
                report.missing_rows = report.missing_rows || [];
                report.missing_rows.push(`${dbSpec.name}.${table.name}(${label})`);
              } else {
                const current = found[0];
                for (const column of rowUpdateColumns) {
                  const expected = row[column] ?? null;
                  const actual = current[column] ?? null;
                  if (actual !== expected && String(actual) !== String(expected)) {
                    const label = pkCols.map((c) => `${c}=${row[c]}`).join(",");
                    tReport.mismatched_rows.push(`${label}.${column}: attendu ${expected}, trouvé ${actual}`);
                    report.mismatched_rows.push(`${dbSpec.name}.${table.name}(${label}).${column}`);
                  }
                }
              }
            }
          }
        } catch (error) {
          tReport.error = error instanceof Error ? error.message : String(error);
        }
      }
    } catch (error) {
      dbReport.error = error instanceof Error ? error.message : String(error);
      report.errors.push(`${dbSpec.name}: ${dbReport.error}`);
    }
  }
  return report;
}
