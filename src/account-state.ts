// State of the account decided by the Lumaris team: Lumaris Pro, message to
// show, emergency stop. It lives in the `settings` database of the account, so
// that main-client-worker reads it without asking anyone.
//
//   GET /account            → { pro_until, pro_reason, message, stopped }
//   PUT /account            → changes only the fields that are sent
//   POST /access {stopped}  → closes or opens the public workers of the account
import { parseConfiguration } from "./worker-updater.ts";

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
const FIELDS = { pro_until: 40, pro_reason: 300, message: 600, stopped: 1 };
const TABLE = "CREATE TABLE IF NOT EXISTS account_state (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)";
// They stay open: one of them is the way back.
const ALWAYS_OPEN = new Set(["admin-client-worker", "initialization-client-worker"]);

async function cloudflare({ token, fetchImpl = fetch }, path, init: any = {}) {
  const response = await fetchImpl(CLOUDFLARE_API + path, {
    method: init.method || "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const body: any = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) throw new Error(`Cloudflare answered ${response.status} on ${path.split("?")[0]}`);
  return body.result;
}

export async function settingsDatabase(cf) {
  const list = await cloudflare(cf, `/accounts/${cf.accountId}/d1/database?name=settings`);
  const found = (list || []).find((item) => item.name === "settings");
  if (!found?.uuid) throw new Error("settings_database_missing");
  return async (sql, params = []) =>
    (await cloudflare(cf, `/accounts/${cf.accountId}/d1/database/${found.uuid}/query`, { method: "POST", body: { sql, params } }))?.[0]?.results || [];
}

export async function readAccountState(cf) {
  const query = await settingsDatabase(cf);
  await query(TABLE);
  const rows = await query("SELECT name, value FROM account_state");
  return Object.fromEntries(rows.map((row) => [row.name, row.name === "stopped" ? row.value === "1" : row.value]));
}

export async function writeAccountState(cf, changes) {
  const query = await settingsDatabase(cf);
  await query(TABLE);
  for (const [name, limit] of Object.entries(FIELDS)) {
    if (!Object.hasOwn(changes, name)) continue;
    const value = name === "stopped" ? (changes[name] === true ? "1" : "0") : String(changes[name] ?? "").slice(0, limit);
    await query(`INSERT INTO account_state (name, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, [name, value, new Date().toISOString()]);
  }
  return readAccountState(cf);
}

/** A stopped account keeps its data: only its public addresses are closed. */
export async function isStopped(cf) {
  // An unavailable state store must never permit a deployment. New accounts
  // with an accessible settings DB and no `stopped` row still resolve false.
  return (await readAccountState(cf)).stopped === true;
}

export async function setAccess(configuration, cf, stopped) {
  // Saved first: a nightly update in the middle must not reopen the account.
  await writeAccountState(cf, { stopped });
  const report = [];
  for (const target of parseConfiguration(configuration)) {
    if (ALWAYS_OPEN.has(target.worker)) continue;
    const path = `/accounts/${cf.accountId}/workers/scripts/${encodeURIComponent(target.worker)}`;
    try {
      const current = await cloudflare(cf, `${path}/subdomain`);
      if (stopped && current?.enabled) await cloudflare(cf, `${path}/subdomain`, { method: "POST", body: { enabled: false, previews_enabled: false } });
      report.push({ name: target.name, status: stopped ? "closed" : "ready" });
    } catch (error) {
      report.push({ name: target.name, status: "error", error: error instanceof Error ? error.message : String(error) });
    }
  }
  // Reopening is done by redeploying: each repository says which worker is public.
  return { stopped, workers: report, redeploy_needed: !stopped };
}
