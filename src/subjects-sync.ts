import { listDatabases, d1Query } from "./database-updater.ts";

// Read-only suggestions for linking existing Lumaris subjects to ED subjects.
// ÉcoleDirecte is never allowed to create, rename, or update local subjects.

const SUBJECTS_DB = "subjects_data";
const SUBJECTS_TABLE = "subjects";

function normName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-FR");
}

function isEmpty(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

export async function inspectSubjectLinks({ token, accountId, edFetch }: any = {}) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured");
  if (typeof edFetch !== "function") throw new Error("ED_CLIENT service binding is not configured");

  const edResponse = await edFetch("/subjects");
  const edBody: any = await edResponse.json().catch(() => ({}));
  if (edBody?.qcm_required) return { ok: false, error: "qcm_required", qcm: edBody };
  if (!edResponse.ok || edBody?.ok === false || edBody?.error) {
    return { ok: false, error: edBody?.error || `ED /subjects failed (${edResponse.status})` };
  }
  if (!Array.isArray(edBody?.subjects)) return { ok: false, error: "Invalid ED subject list" };

  const databases = await listDatabases(token, accountId);
  const db = databases.find((item) => item.name === SUBJECTS_DB);
  if (!db?.uuid) return { ok: false, error: `Database '${SUBJECTS_DB}' not found` };
  const localRows = await d1Query(
    token,
    accountId,
    db.uuid,
    `SELECT subject_id, subject_name, ed_subject_id, ed_subject_code, ed_subject_name FROM ${SUBJECTS_TABLE}`
  );

  const byEdId = new Map();
  const byEdCode = new Map();
  const byName = new Map();
  for (const row of localRows as any[]) {
    if (!isEmpty(row.ed_subject_id)) byEdId.set(String(row.ed_subject_id), row);
    if (!isEmpty(row.ed_subject_code)) byEdCode.set(String(row.ed_subject_code), row);
    for (const name of [row.ed_subject_name, row.subject_name]) {
      const key = normName(name);
      if (key && !byName.has(key)) byName.set(key, row);
    }
  }

  const seen = new Set();
  const link_candidates = [];
  for (const ed of edBody.subjects) {
    if (!ed || typeof ed !== "object") continue;
    const name = String(ed.name ?? "").trim();
    if (!name) continue;
    const id = ed.id ?? null;
    const code = ed.code ?? null;
    const identity = !isEmpty(id) ? `id:${id}` : !isEmpty(code) ? `code:${code}` : `name:${normName(name)}`;
    if (seen.has(identity)) continue;
    seen.add(identity);

    const local = (!isEmpty(id) && byEdId.get(String(id))) ||
      (!isEmpty(code) && byEdCode.get(String(code))) ||
      byName.get(normName(name)) || null;
    link_candidates.push({
      id,
      code,
      name,
      sources: Array.isArray(ed.sources) ? ed.sources : [],
      suggested_subject_id: local?.subject_id ?? null,
    });
  }

  return {
    ok: true,
    ed_subjects: link_candidates.length,
    local_subjects: localRows.length,
    link_candidates,
    warnings: Array.isArray(edBody.warnings) ? edBody.warnings : [],
  };
}
