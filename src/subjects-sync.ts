import { listDatabases, d1Query } from "./database-updater.ts";

// Reconciles the local `subjects` table (subjects_data D1) with the matières
// exposed by ÉcoleDirecte through the ed-client-worker `/subjects` route.
//
// Matching order per ED subject: ed_subject_id → ed_subject_code →
// normalized name (ed_subject_name, then subject_name).
// Matched rows get their empty ED fields filled (never overwritten).
// Unmatched ED subjects are inserted with the next free subject_id.
// Local subjects with no ED counterpart are only reported — nothing is
// ever deleted or renamed.

const SUBJECTS_DB = "subjects_data";
const SUBJECTS_TABLE = "subjects";

function normName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function isEmpty(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

export async function syncSubjects({ token, accountId, edFetch, apply = true }: any = {}) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured");
  if (typeof edFetch !== "function") throw new Error("ED_CLIENT service binding is not configured");

  // 1) Fetch the ED subject list through the internal ed-client-worker.
  const edResponse = await edFetch("/subjects");
  const edBody: any = await edResponse.json().catch(() => ({}));
  if (edBody?.qcm_required) {
    return { ok: false, error: "qcm_required", qcm: edBody };
  }
  if (!edResponse.ok || edBody?.ok === false || edBody?.error) {
    return { ok: false, error: edBody?.error || `ED /subjects failed (${edResponse.status})` };
  }
  if (!Array.isArray(edBody?.subjects)) return { ok: false, error: "Invalid ED subject list" };
  const edSubjects = edBody.subjects;

  // 2) Locate the subjects_data database.
  const databases = await listDatabases(token, accountId);
  const db = databases.find((d) => d.name === SUBJECTS_DB);
  if (!db?.uuid) return { ok: false, error: `Database '${SUBJECTS_DB}' not found` };

  const rows = await d1Query(
    token, accountId, db.uuid,
    `SELECT subject_id, subject_name, ed_subject_id, ed_subject_code, ed_subject_name FROM ${SUBJECTS_TABLE}`
  );

  // 3) Index local rows for matching.
  const byEdId = new Map();
  const byEdCode = new Map();
  const byName = new Map();
  let nextId = 1;
  for (const row of rows as any[]) {
    const id = Number(row.subject_id) || 0;
    if (id >= nextId) nextId = id + 1;
    const edId = row.ed_subject_id;
    const edCode = row.ed_subject_code;
    if (!isEmpty(edId)) byEdId.set(String(edId), row);
    if (!isEmpty(edCode)) byEdCode.set(String(edCode), row);
    for (const candidate of [row.ed_subject_name, row.subject_name]) {
      const key = normName(candidate);
      if (key && !byName.has(key)) byName.set(key, row);
    }
  }

  const report: any = {
    ok: true,
    apply,
    ed_subjects: edSubjects.length,
    local_subjects: rows.length,
    added: [],
    updated: [],
    unmatched_local: [],
    warnings: edBody.warnings || [],
  };

  const claimed = new Set();
  const seen = new Set<string>();
  for (const ed of edSubjects) {
    if (!ed || typeof ed !== "object") continue;
    const edName = String(ed.name ?? "").trim();
    if (!edName) continue;
    const edId = ed.id ?? null;
    const edCode = ed.code ?? null;
    // The same subject can appear in more than one period. Pair it once,
    // before allocating an id for a supposedly unmatched entry.
    const identity = !isEmpty(edId) ? "id:" + edId : !isEmpty(edCode) ? "code:" + edCode : "name:" + normName(edName);
    if (seen.has(identity)) continue;
    seen.add(identity);

    let row = null;
    if (!isEmpty(edId) && byEdId.has(String(edId))) row = byEdId.get(String(edId));
    if (!row && !isEmpty(edCode) && byEdCode.has(String(edCode))) row = byEdCode.get(String(edCode));
    if (!row) {
      const key = normName(edName);
      if (byName.has(key)) row = byName.get(key);
    }
    if (row && claimed.has(row.subject_id)) row = null; // already paired

    if (row) {
      claimed.add(row.subject_id);
      // Fill only the fields that are currently empty.
      const sets: string[] = [];
      const fills: any[] = [];
      const put = (col, value) => {
        if (!isEmpty(value) && isEmpty(row[col])) {
          sets.push(`"${col}" = ?`);
          fills.push(value);
        }
      };
      put("ed_subject_id", edId);
      put("ed_subject_code", edCode);
      put("ed_subject_name", edName);
      put("subject_name", edName);
      if (sets.length) {
        fills.push(Number(row.subject_id));
        if (apply) {
          await d1Query(
            token, accountId, db.uuid,
            `UPDATE ${SUBJECTS_TABLE} SET ${sets.join(", ")} WHERE subject_id = ?`,
            fills
          );
        }
        report.updated.push({
          subject_id: row.subject_id,
          subject_name: row.subject_name || edName,
          filled: sets.map((s) => s.match(/"(\w+)"/)?.[1]),
        });
        // Reflect the fill locally so later ED entries match correctly.
        for (const col of ["ed_subject_id", "ed_subject_code", "ed_subject_name", "subject_name"]) {
          const m = sets.findIndex((s) => s.includes(`"${col}"`));
          if (m >= 0) row[col] = fills[m];
        }
      }
      continue;
    }

    // New subject — insert with the next free id.
    const newId = nextId++;
    if (apply) {
      await d1Query(
        token, accountId, db.uuid,
        `INSERT INTO ${SUBJECTS_TABLE} (subject_id, subject_name, ed_subject_id, ed_subject_code, ed_subject_name, methods)
         VALUES (?, ?, ?, ?, ?, '[]')`,
        [newId, edName, isEmpty(edId) ? null : edId, isEmpty(edCode) ? null : edCode, edName]
      );
    }
    report.added.push({
      subject_id: newId,
      subject_name: edName,
      ed_subject_id: isEmpty(edId) ? null : edId,
      ed_subject_code: isEmpty(edCode) ? null : edCode,
      sources: ed.sources || [],
    });
    // Register so a later ED entry can't claim the same slot twice.
    const stub: any = {
      subject_id: newId,
      subject_name: edName,
      ed_subject_id: isEmpty(edId) ? null : edId,
      ed_subject_code: isEmpty(edCode) ? null : edCode,
      ed_subject_name: edName,
    };
    byName.set(normName(edName), stub);
    if (!isEmpty(edId)) byEdId.set(String(edId), stub);
    if (!isEmpty(edCode)) byEdCode.set(String(edCode), stub);
  }

  // Local subjects that matched nothing on the ED side — informational only.
  const matchedIds = new Set([...claimed].map(String));
  for (const row of rows as any[]) {
    if (!matchedIds.has(String(row.subject_id))) {
      report.unmatched_local.push({
        subject_id: row.subject_id,
        subject_name: row.subject_name,
        ed_subject_name: row.ed_subject_name || null,
      });
    }
  }

  return report;
}
