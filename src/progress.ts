// Numeric progress of an account update, readable while it runs.
//
// Every leg of the fan-out is a separate invocation (SELF binding), so the
// state lives in the `settings` D1 — one row, rewritten at each step. The
// admin page polls GET /progress through admin-client-worker and shows a real
// done/total counter, never a dump of log lines.
//
//   { run_id, state, step, steps, phase, done, total, label,
//     percent, started_at, updated_at, error }
//
// `step`/`steps` describe the leg inside a global run (storage → gateways →
// workers); scoped calls use step 0 of 1. All writes are best-effort: a
// progress failure must never fail a deployment.
import { settingsDatabase } from "./account-state.ts";
import { logWarn, errMsg } from "./log.ts";

const TABLE = `CREATE TABLE IF NOT EXISTS deploy_progress (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  run_id TEXT NOT NULL,
  state TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  steps INTEGER NOT NULL DEFAULT 1,
  phase TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL DEFAULT '',
  percent REAL NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  error TEXT NOT NULL DEFAULT ''
)`;

let ready: Promise<any> | null = null;
let queryCache: ((sql: string, params?: any[]) => Promise<any[]>) | null = null;

function query(env, cf) {
  if (!queryCache) {
    ready = ready || settingsDatabase(cf).catch((error) => { ready = null; throw error; });
    queryCache = async (sql: string, params: any[] = []) => (await ready!)(sql, params);
  }
  return queryCache;
}

const now = () => new Date().toISOString();
const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.floor(value)));

// Global percent: finished steps count fully, the current step counts its
// own done/total. Monotonic as long as legs report in order.
function percentOf(step: number, steps: number, done: number, total: number) {
  const stepsDone = clamp(step, Math.max(1, steps));
  const inside = total > 0 ? clamp(done, total) / total : 0;
  return Math.round(((stepsDone + inside) / Math.max(1, steps)) * 1000) / 10;
}

async function write(env, cf, sql: string, params: any[] = []) {
  try {
    const q = await query(env, cf);
    await q(TABLE);
    await q(sql, params);
  } catch (error) {
    logWarn("update.progress.write_failed", { error: errMsg(error) });
  }
}

/**
 * Joins the running update or opens a new one, then points it at `phase`.
 * Returns the run id (null when the store is unreachable — callers then skip
 * further ticks). `total` may be refined by later ticks.
 */
export async function claimPhase(env, cf, { step = 0, steps = 1, phase = "", total = 0, label = "" } = {}) {
  const stamp = now();
  const runId = crypto.randomUUID();
  try {
    const q = await query(env, cf);
    await q(TABLE);
    const row = (await q("SELECT run_id, state, started_at FROM deploy_progress WHERE id = 1"))[0];
    const active = row?.state === "running" ? row : null;
    const id = active?.run_id || runId;
    const startedAt = active?.started_at || stamp;
    await q(`INSERT INTO deploy_progress (id, run_id, state, step, steps, phase, done, total, label, percent, started_at, updated_at, error)
      VALUES (1, ?, 'running', ?, ?, ?, 0, ?, ?, ?, ?, ?, '')
      ON CONFLICT(id) DO UPDATE SET
        run_id = excluded.run_id, state = 'running', step = excluded.step, steps = excluded.steps,
        phase = excluded.phase, done = 0, total = excluded.total, label = excluded.label,
        percent = excluded.percent, updated_at = excluded.updated_at, error = ''`,
      [id, clamp(step, Math.max(1, steps)), Math.max(1, steps), String(phase).slice(0, 80), clamp(total, 100000), String(label).slice(0, 120),
        percentOf(step, steps, 0, total), startedAt, stamp]);
    return { runId: id, step, steps };
  } catch (error) {
    logWarn("update.progress.claim_failed", { error: errMsg(error) });
    return null;
  }
}

/** done/total inside the current phase; percent grows monotonically. */
export async function tickPhase(env, cf, run, { done = 0, total = 0, label = "" }: { done?: number; total?: number; label?: string } = {}) {
  if (!run) return;
  const { step, steps } = run;
  await write(env, cf, `UPDATE deploy_progress SET done = ?, total = ?, label = ?, percent = ?, updated_at = ?
    WHERE id = 1 AND run_id = ? AND state = 'running'`,
    [clamp(done, 100000), clamp(total, 100000), String(label).slice(0, 120),
      percentOf(step, steps, done, total), now(), run.runId]);
}

/** Marks the current phase finished. The last step of a run also closes it. */
export async function endPhase(env, cf, run, { ok = true, error = "" } = {}) {
  if (!run) return;
  const { step, steps } = run;
  const last = step >= steps - 1;
  await write(env, cf, `UPDATE deploy_progress SET done = total, percent = ?, updated_at = ?, error = ?,
      state = CASE WHEN ? THEN 'error' WHEN ? THEN 'done' ELSE state END
    WHERE id = 1 AND run_id = ? AND state = 'running'`,
    [percentOf(step, steps, 1, 1), now(), String(error).slice(0, 300),
      ok ? 0 : 1, last ? 1 : 0, run.runId]);
  if (last && ok) {
    await write(env, cf, `UPDATE deploy_progress SET percent = 100 WHERE id = 1 AND run_id = ?`, [run.runId]);
  }
}

/** Closes a run whose remaining legs were skipped (failed earlier leg). */
export async function abortRun(env, cf, { error = "" } = {}) {
  await write(env, cf, `UPDATE deploy_progress SET state = 'error', error = ?, updated_at = ?
    WHERE id = 1 AND state = 'running'`, [String(error).slice(0, 300), now()]);
}

/** Latest progress for the admin page; {state:'idle'} before the first run. */
export async function readProgress(env, cf) {
  try {
    const q = await query(env, cf);
    await q(TABLE);
    const row = (await q("SELECT * FROM deploy_progress WHERE id = 1"))[0];
    if (!row) return { state: "idle" };
    return {
      state: row.state,
      run_id: row.run_id,
      step: row.step,
      steps: row.steps,
      phase: row.phase,
      done: row.done,
      total: row.total,
      label: row.label,
      percent: row.percent,
      started_at: row.started_at,
      updated_at: row.updated_at,
      error: row.error || undefined,
    };
  } catch (error) {
    return { state: "unavailable", error: errMsg(error).slice(0, 200) };
  }
}
