import { updateSingleWorker, auditWorkers, ensureDeclaredGateways, auditResources, parseConfiguration, orderSecurityWorkers } from "./worker-updater.ts";
import { syncDatabases, verifyDatabases, schemaWorkItems } from "./database-updater.ts";
import { inspectSubjectLinks } from "./subjects-sync.ts";
import { handleCredentialsRoute } from "./credentials.ts";
import { isStopped, readAccountState, setAccess, writeAccountState } from "./account-state.ts";
import { fanOutInDependencyOrder, fanoutFailure } from "./fanout.ts";
import { workerRequestAnalytics } from "./worker-analytics.ts";
import { abortRun, claimPhase, endPhase, readProgress, tickPhase } from "./progress.ts";
import { logInfo, logWarn, logError, errMsg, job } from "./log.ts";

// Syncing every D1 database inside a single Worker invocation exceeds the
// Cloudflare subrequest limit (one API call per table introspection/ALTER).
// The chained helpers below fan out one (database, table) pair per HTTP call
// to this worker's own /storage/<db>/<table> route — each call is a separate
// invocation with a fresh subrequest budget.
function selfFetch(env, _origin, path, method) {
  if (!env.SELF?.fetch) throw new Error("SELF binding required");
  return env.SELF.fetch(`https://update-client-account${path}`, { method });
}

function mergeSyncReport(merged, body) {
  for (const key of ["databases_created", "tables_created", "tables_renamed", "tables_replaced", "columns_added", "indexes_created", "rows_inserted", "rows_updated"]) {
    if (Array.isArray(body[key])) merged[key].push(...body[key]);
  }
  if (Array.isArray(body.errors)) merged.errors.push(...body.errors);
  for (const dbReport of body.databases || []) {
    let slot = merged.databases.find((d) => d.name === dbReport.name);
    if (!slot) {
      slot = { name: dbReport.name, uuid: dbReport.uuid || null, created: false, tables: [] };
      merged.databases.push(slot);
    }
    if (dbReport.uuid) slot.uuid = dbReport.uuid;
    if (dbReport.created) slot.created = true;
    if (dbReport.error) slot.error = dbReport.error;
    if (Array.isArray(dbReport.tables)) slot.tables.push(...dbReport.tables);
  }
}

function mergeVerifyReport(merged, body) {
  for (const key of ["missing_databases", "missing_tables", "missing_columns", "extra_columns", "missing_indexes", "mismatched_indexes", "mismatched_rows"]) {
    if (Array.isArray(body[key])) merged[key].push(...body[key]);
  }
  if (Array.isArray(body.errors)) merged.errors.push(...body.errors);
  for (const dbReport of body.databases || []) {
    let slot = merged.databases.find((d) => d.name === dbReport.name);
    if (!slot) {
      slot = { name: dbReport.name, uuid: dbReport.uuid || null, exists: false, tables: [] };
      merged.databases.push(slot);
    }
    if (dbReport.uuid) slot.uuid = dbReport.uuid;
    if (dbReport.exists) slot.exists = true;
    if (dbReport.error) slot.error = dbReport.error;
    if (Array.isArray(dbReport.tables)) slot.tables.push(...dbReport.tables);
  }
}

async function chainedStorage(env, origin, { method = "POST", onlyDb = null, onlyTable = null, progress = null } = {}) {
  const items = schemaWorkItems().filter(
    (item) => (!onlyDb || item.db === onlyDb) && (!onlyTable || item.table === onlyTable)
  );
  const isVerify = method === "GET";
  const merged: any = isVerify ? {
    chained: true, items: items.length,
    databases: [], missing_databases: [], missing_tables: [], missing_columns: [],
    extra_columns: [], missing_indexes: [], mismatched_indexes: [], mismatched_rows: [], errors: [],
  } : {
    chained: true, items: items.length,
    databases: [], databases_created: [], tables_created: [], tables_renamed: [], tables_replaced: [],
    columns_added: [], indexes_created: [], rows_inserted: [], rows_updated: [], errors: [],
  };
  // Group work by database: an unscoped run makes ONE self-call per database
  // (8 fetches) instead of one per table (37+) — each /storage/<db> child then
  // chains its own tables inside its own subrequest budget. Scoped runs
  // (onlyDb / onlyTable) keep the per-table fan-out since they fit easily.
  const byDb = new Map<string, typeof items>();
  for (const item of items) {
    if (!byDb.has(item.db)) byDb.set(item.db, []);
    byDb.get(item.db)!.push(item);
  }
  let done = 0;
  const total = [...byDb.values()].reduce((sum, dbItems) => sum + ((onlyDb || onlyTable || dbItems.length === 1) ? dbItems.length : 1), 0);
  const run = progress
    ? await claimPhase(progress.env, progress.cf, { step: progress.step, steps: progress.steps, phase: "stockage", total, label: "storage" })
    : null;
  const tick = run
    ? (doneNow, totalNow, label) => tickPhase(progress.env, progress.cf, run, { done: doneNow, total: totalNow, label })
    : null;
  for (const [dbName, dbItems] of byDb) {
    const paths = (onlyDb || onlyTable || dbItems.length === 1)
      ? dbItems.map((i) => `/storage/${encodeURIComponent(i.db)}/${encodeURIComponent(i.table)}`)
      : [`/storage/${encodeURIComponent(dbName)}`];
    for (const path of paths) {
      try {
        const res = await selfFetch(env, origin, path, method);
        const body: any = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
        if (isVerify) mergeVerifyReport(merged, body); else mergeSyncReport(merged, body);
      } catch (error) {
        merged.errors.push(`${dbName}: ${error instanceof Error ? error.message : String(error)}`);
      }
      done++;
      await tick?.(done, total, dbName);
    }
  }
  if (progress) {
    await endPhase(progress.env, progress.cf, run, {
      ok: merged.errors.length === 0,
      error: merged.errors.length ? `${merged.errors.length} storage item(s) failed` : "",
    });
  }
  return merged;
}

// Worker redeploys only. The global /api/internal/all pass runs D1 sync in a
// separate service-binding leg before this worker fan-out.
//
// Each worker deploy burns dozens of subrequests (repo tarball, esm.sh
// bundles, several Cloudflare API calls). Deploying the whole fleet in one
// invocation exhausts the per-invocation subrequest budget and the tail
// workers fail with "Too many subrequests". So runAll chains one self-request
// per worker through /workers/<name> — every deploy gets a fresh budget.
async function runAll(env, origin = null, { step = 0, steps = 1 } = {}) {
  const targets = orderSecurityWorkers(parseConfiguration(env.CONFIGURATION));
  const cf = { token: env.CLOUDFLARE_ACCOUNT_TOKEN, accountId: env.CLOUDFLARE_ACCOUNT_ID };
  const run = await claimPhase(env, cf, { step, steps, phase: "workers", total: targets.length, label: "workers" });
  const results = [];
  for (const target of targets) {
    try {
      const res = await selfFetch(env, origin, `/workers/${encodeURIComponent(target.name)}`, "POST");
      const body: any = await res.json().catch(() => ({}));
      const entry = res.ok
        ? body
        : { name: target.name, status: "error", error: body?.error || `HTTP ${res.status}` };
      if (entry?.status === "error") {
        logWarn("update.worker.failed", { worker: target.name, error: entry.error });
      }
      results.push(entry);
    } catch (error: any) {
      const message = error?.message || String(error);
      logWarn("update.worker.failed", { worker: target.name, error: message });
      results.push({ name: target.name, status: "error", error: message });
    }
    await tickPhase(env, cf, run, { done: results.length, total: targets.length, label: target.name });
  }
  const failures = results.filter((r: any) => r?.status === "error").length;
  await endPhase(env, cf, run, { ok: failures === 0, error: failures ? `${failures} worker(s) failed` : "" });
  logInfo("update.workers.done", { total: results.length, failures });
  return results;
}

// One trigger → dependency-safe updates. Each leg is a self-request through
// the SELF binding, so it runs in its own invocation with a fresh subrequest
// budget. D1 must finish before workers can create/write tables. Legs:
//   /workers  — chained per-worker deploys (runAll)
//   /storage  — chained per-table D1 schema sync
//   /gateway  — AI gateways declared by the repos' wrangler files
async function fanOutAll(env, origin) {
  // Legs carry their position in the global run (?step=&steps=) so each
  // invocation — separate subrequest budget — reports into the same progress
  // row the admin page polls.
  const STEP = { storage: 0, ai_gateways: 1, workers: 2 };
  const runLeg = async (path, key) => {
    try {
      const res = await selfFetch(env, origin, `${path}?step=${STEP[key] ?? 0}&steps=3`, "POST");
      const body: any = await res.json().catch(() => ({}));
      const value = res.ok ? body : { error: body?.error || `HTTP ${res.status}` };
      const failure = fanoutFailure(value);
      if (failure) logWarn("update.fanout.leg_failed", { leg: key, error: failure });
      return value;
    } catch (error: any) {
      const message = error?.message || String(error);
      logWarn("update.fanout.leg_failed", { leg: key, error: message });
      return { error: message };
    }
  };
  const report = await fanOutInDependencyOrder(runLeg);
  logInfo("update.fanout.done", {
    legs: Object.keys(report).length,
    failed: Object.values(report).filter((value) => fanoutFailure(value) !== null).length,
  });
  return report;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;
    const corsHeaders = { "Content-Type":"application/json", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" };
    const isInternal = ["https://updater.internal","https://update-client-account"].includes(url.origin);
    if (!isInternal) {
      return new Response(null, {status:404, headers:corsHeaders});
    }

    // =========================
    // 🧭 ORGANIZED API (internal-only)
    //   GET  = verify / report (read-only)
    //   POST = apply / deploy / sync
    //
    //   /all                          everything: workers + storage + gateway + resources
    //   /workers[/<name>]             deploy or audit worker(s)
    //   /storage[/<db>[/<table>]]     verify columns or sync D1 schema
    //   /gateway[/<id>]               AI gateways declared by the repos
    //   /account, /access             Lumaris Pro, message and emergency stop
    //   /resources[/<type>]           KV, R2, Vectorize, Secrets Store, Workflows, Queues, workers.dev
    // =========================
    const cf = {
      token: env.CLOUDFLARE_ACCOUNT_TOKEN,
      githubToken: env.GITHUB_TOKEN,
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
    };
    const IDENT = /^[A-Za-z_][A-Za-z0-9_-]*$/;
    // Position of this invocation inside a global run, passed by the fan-out
    // orchestrator as ?step=&steps= (standalone calls default to 0/1).
    const runStep = {
      step: Math.max(0, parseInt(url.searchParams.get("step") ?? "0", 10) || 0),
      steps: Math.max(1, parseInt(url.searchParams.get("steps") ?? "1", 10) || 1),
    };
    const err = (message, status = 400) =>
      new Response(JSON.stringify({ error: message }), { status, headers: corsHeaders });
    const ok = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: corsHeaders });

    if (isInternal) {
      const seg = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const [root, a, b] = seg;

      // ---------- /all ----------
      if (root === "all" && seg.length === 1) {
        if (method === "GET") {
          const [workers, resources] = await Promise.all([
            auditWorkers(env.CONFIGURATION, cf).catch((e) => ({ error: e.message })),
            auditResources({ ...cf, type: "ai_gateways" }).catch((e) => ({ error: e.message })),
          ]);
          // Storage verify via self-call: fresh subrequest budget.
          const storageRes = await selfFetch(env, url.origin, "/storage", "GET");
          const storage = await storageRes.json().catch(() => ({}));
          return ok({
            workers,
            storage,
            ai_gateways: resources.ai_gateways,
            manager: {
              token_configured: Boolean(cf.token),
              account_configured: Boolean(cf.accountId),
            },
            checked_at: new Date().toISOString(),
          });
        }
        if (method === "POST") {
          // Dependency order: D1 schema first, worker deploys second. Each
          // leg runs in its own invocation. User subjects are never reconciled
          // from ÉcoleDirecte during a deployment.
          if (await isStopped(cf)) return err("Account is stopped", 409);
          const report = await fanOutAll(env, url.origin);
          const errors = Object.entries(report)
            .flatMap(([key, value]: any) => {
              const failure = fanoutFailure(value);
              return failure ? [`${key}: ${failure}`] : [];
            });
          return ok({ ...report, errors });
        }
        return err("Method not allowed", 405);
      }

      // ---------- /workers[/<name>] ----------
      if (root === "workers" && seg.length <= 2) {
        if (method === "GET") {
          try { return ok(await auditWorkers(env.CONFIGURATION, { ...cf, name: a })); }
          catch (e: any) { return err(e.message, 404); }
        }
        if (method === "POST") {
          try {
            if (a) return ok(await updateSingleWorker(env.CONFIGURATION, a, { ...cf, stopped: await isStopped(cf) }));
            // Emergency stop: the fleet-wide pass refuses to run while the
            // account is stopped; single-worker redeploys stay available.
            if (await isStopped(cf)) return err("Account is stopped", 409);
            return ok(await runAll(env, url.origin, runStep));
          } catch (e: any) { return err(e.message, 500); }
        }
        return err("Method not allowed", 405);
      }

      // ---------- /progress ----------
      // Numeric state of the running (or last) global update, polled by the
      // admin page. Read-only.
      if (root === "progress" && seg.length === 1) {
        if (method !== "GET") return err("Method not allowed", 405);
        return ok(await readProgress(env, cf));
      }

      // ---------- /account, /access ----------
      if ((root === "account" || root === "access") && seg.length === 1) {
        try {
          if (root === "account" && method === "GET") return ok(await readAccountState(cf));
          const input: any = await request.json().catch(() => ({}));
          if (root === "account" && method === "PUT") {
            const { stopped: _stopped, ...changes } = input || {};
            return ok(await writeAccountState(cf, changes));
          }
          if (root === "access" && method === "POST" && typeof input?.stopped === "boolean") {
            return ok(await setAccess(env.CONFIGURATION, cf, input.stopped));
          }
          return err("Method not allowed", 405);
        } catch (e: any) { return err(e.message, 502); }
      }

      // ---------- /storage[/<db>[/<table>]] ----------
      if (root === "storage" && seg.length <= 3) {
        const onlyDb = a || null;
        const onlyTable = b || null;
        if ((onlyDb && !IDENT.test(onlyDb)) || (onlyTable && !IDENT.test(onlyTable))) {
          return err("Invalid database or table name");
        }
        // A single table fits one invocation; anything wider is chained so
        // each (db, table) pair gets its own subrequest budget.
        const wide = !onlyTable;
        if (method === "GET") {
          try {
            const report = wide
              ? await chainedStorage(env, url.origin, { method: "GET", onlyDb, onlyTable })
              : await verifyDatabases({ ...cf, onlyDb, onlyTable });
            if (onlyDb && !report.databases.length) return err(`Unknown database '${onlyDb}'`, 404);
            if (onlyTable && !report.databases.some((d: any) => d.tables.length)) {
              return err(`Unknown table '${onlyDb}.${onlyTable}'`, 404);
            }
            return ok(report);
          } catch (e: any) { return err(e.message, 500); }
        }
        if (method === "POST") {
          try {
            // Only the unscoped run reports progress; scoped admin calls are
            // diagnostics and stay silent.
            const progress = wide && !onlyDb ? { env, cf, ...runStep } : null;
            const report = wide
              ? await chainedStorage(env, url.origin, { method: "POST", onlyDb, onlyTable, progress })
              : await syncDatabases({ ...cf, onlyDb, onlyTable });
            return ok(report);
          } catch (e: any) { return err(e.message, 500); }
        }
        return err("Method not allowed", 405);
      }

      // ---------- /gateway[/<id>] ----------
      if (root === "gateway" && seg.length <= 2) {
        if (method === "GET") {
          const report = await auditResources({ ...cf, type: "ai_gateways" }).catch((e) => ({ error: e.message }));
          const gateways = report.ai_gateways;
          const list = Array.isArray(gateways) ? gateways : gateways?.result || [];
          if (a) {
            const found = list.find((g: any) => (g.id || g.name) === a);
            return found ? ok(found) : err(`Unknown AI gateway '${a}'`, 404);
          }
          return ok(list);
        }
        if (method === "POST") {
          const run = await claimPhase(env, cf, { ...runStep, phase: "passerelles IA", total: 1, label: "ai_gateways" });
          try {
            const report = await ensureDeclaredGateways(env.CONFIGURATION, { ...cf, onlyId: a });
            await endPhase(env, cf, run, { ok: !(report as any)?.error });
            return ok(report);
          } catch (e: any) {
            await endPhase(env, cf, run, { ok: false, error: e.message });
            return err(e.message, 500);
          }
        }
        return err("Method not allowed", 405);
      }

      // ---------- /analytics/workers-requests ----------
      // Account-wide request counts stay behind the internal service binding.
      // Analytics are exposed only through internal service bindings.
      if (root === "analytics" && a === "workers-requests" && seg.length === 2) {
        if (method !== "GET") return err("Method not allowed", 405);
        return ok(await workerRequestAnalytics(env));
      }

      // ---------- /subjects ----------
      // Read-only preview of possible links. ED never creates or modifies
      // user-defined Lumaris subjects through the updater.
      if (root === "subjects" && seg.length === 1) {
        if (method !== "GET") return err("Method not allowed", 405);
        const edFetch = (path: string) =>
          env.ED_CLIENT
            ? env.ED_CLIENT.fetch(`https://ed.internal${path}`)
            : Promise.reject(new Error("ED_CLIENT service binding is not configured"));
        try {
          const report = await inspectSubjectLinks({ ...cf, edFetch });
          if (report && report.ok === false) return err(report.error, 502);
          return ok(report);
        } catch (e: any) { return err(e.message, 500); }
      }

      // ---------- /credentials[/<worker>/<secret>] ----------
      // Managed external-account secrets (MEGA_* and AI provider tokens).
      if (isInternal) {
        const credResp = await handleCredentialsRoute(url, method, request, env);
        if (credResp) return credResp;
      }

      // ---------- /resources[/<type>] ----------
      if (root === "resources" && seg.length <= 2) {
        const types = ["subdomain", "kv", "r2", "vectorize", "secrets_store", "workflows", "queues", "ai_gateways"];
        if (a && !types.includes(a)) return err(`Unknown resource type '${a}'. Available: ${types.join(", ")}`);
        const report = await auditResources({ ...cf, type: a }).catch((e) => ({ error: e.message }));
        return ok(a ? report[a] : report);
      }
    }

    if (url.pathname === "/api/update-workers") {
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }

      try {
        
        if (!env.CLOUDFLARE_ACCOUNT_TOKEN) {
          throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured in worker secrets");
        }
        if (!env.CLOUDFLARE_ACCOUNT_ID) {
          throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured in worker secrets");
        }
        if (await isStopped(cf)) {
          return new Response(JSON.stringify({ error: "Account is stopped" }), { status: 409, headers: corsHeaders });
        }

        const results = await runAll(env, url.origin);
        return new Response(JSON.stringify({ results }), { headers: corsHeaders });
      } catch (error: any) {
        logError("update.request.error", { path: "/api/update-workers", error: errMsg(error) });
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: corsHeaders,
        });
      }
    }

    // Declarative D1 schema sync — internal-only, driven by schema.json.
    // It only replaces a table when its schema explicitly sets
    // drop_existing_for_rename together with renamed_from.
    if (url.pathname === "/api/database" || url.pathname === "/database") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST" && method !== "GET") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST, GET" },
        });
      }
      try {
        const report = await chainedStorage(env, url.origin, { method: "POST", progress: { env, cf, step: 0, steps: 1 } });
        return new Response(JSON.stringify(report), { headers: corsHeaders });
      } catch (error: any) {
        logError("update.request.error", { path: "/api/database", error: errMsg(error) });
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: corsHeaders,
        });
      }
    }

    // Internal trigger used by `crons-client-worker`. Keep the service-binding
    // request open until deployment finishes: HTTP requests have no hard wall
    // time while connected, unlike waitUntil() after the response (30 seconds).
    if (url.pathname === "/api/internal/update-workers") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      try {
        if (await isStopped({ token: env.CLOUDFLARE_ACCOUNT_TOKEN, accountId: env.CLOUDFLARE_ACCOUNT_ID })) {
          return err("Account is stopped", 409);
        }
        const results = await job("internal-worker-update", () => runAll(env, url.origin));
        const failures = results.filter((result: any) => result?.status === "error");
        return Response.json({ completed: failures.length === 0, results }, {
          status: failures.length ? 502 : 200,
          headers: corsHeaders,
        });
      } catch (error) {
        logError("update.internal.failed", { leg: "workers", error: errMsg(error) });
        return err(errMsg(error), 500);
      }
    }

    // D1 schema sync as its own invocation. The connected caller waits for the
    // report, while each database/table child still gets its own subrequest budget.
    if (url.pathname === "/api/internal/sync-databases") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      try {
        const report = await job("internal-db-sync", () => chainedStorage(env, url.origin, { method: "POST", progress: { env, cf, step: 0, steps: 1 } }));
        logInfo("update.internal.done", { leg: "storage" });
        return Response.json({ completed: report.errors.length === 0, report }, {
          status: report.errors.length ? 502 : 200,
          headers: corsHeaders,
        });
      } catch (error) {
        logError("update.internal.failed", { leg: "storage", error: errMsg(error) });
        return err(errMsg(error), 500);
      }
    }

    // Everything: D1 schema first, then workers and dependent subject
    // reconciliation. Awaiting keeps the chain alive beyond waitUntil's limit.
    if (url.pathname === "/api/internal/all") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      try {
        if (await isStopped(cf)) return err("Account is stopped", 409);
        const report = await job("internal-fanout", () => fanOutAll(env, url.origin));
        logInfo("update.internal.done", { leg: "all" });
        const failures = Object.values(report).filter((value) => fanoutFailure(value) !== null);
        return Response.json({ completed: failures.length === 0, ...report }, {
          status: failures.length ? 502 : 200,
          headers: corsHeaders,
        });
      } catch (error) {
        logError("update.internal.failed", { leg: "all", error: errMsg(error) });
        return err(errMsg(error), 500);
      }
    }

    // =========================
    // 📶 MAIN API
    // =========================
    if (url.pathname.startsWith("/api/")) {
      try {
        const resp = { object: "nothing" };
        return new Response(JSON.stringify({
          resp
        }), {
          headers: corsHeaders
        })
      } catch (e) {
        logError("api.request.error", { path: url.pathname, error: errMsg(e) });
        return new Response(JSON.stringify({
          error: e?.message,
        }), {
          status: 500,
          headers: corsHeaders
        });
      }
    }
    // =========================
    // 🌐 SITE (Cloudflare assets)
    // =========================
    // Add CORS headers for assets to allow browser loading
    if (url.pathname.startsWith("/assets/") && method==="GET") {
      const assetResponse = await env.ASSETS.fetch(request);

      if (assetResponse.ok) {
        return new Response(assetResponse.body, {
          headers: {
            ...corsHeaders,
            "Content-Type": assetResponse.headers.get("Content-Type") || "application/octet-stream",
          }
        });
      }
      return assetResponse;
    }
    // Pages
    if (
      url.pathname === "/" ||
      url.pathname === ""
    ) {
      const assetUrl = new URL(request.url);
      assetUrl.pathname = "/pages/home/index.html";
      return env.ASSETS.fetch(new Request(assetUrl, request));
    }
    return env.ASSETS.fetch(request)
  },

  // Queue consumer — crons-client-worker enqueues {job:"all"} for the daily
  // deploy pass. Runs as a queue consumer (not an HTTP request) so client
  // traffic always takes precedence; failures retry via the queue.
  async queue(batch, env) {
    for (const message of batch.messages) {
      const body: any = message.body;
      const cf = { token: env.CLOUDFLARE_ACCOUNT_TOKEN, accountId: env.CLOUDFLARE_ACCOUNT_ID };
      if (body?.job !== "all") {
        message.ack();
        continue;
      }
      try {
        // A missing/unavailable state store fails closed: the deployment is
        // retried and never allowed to proceed on an unknown stop state.
        if (await isStopped(cf)) {
          logInfo("update.queue.skipped", { reason: "account_stopped" });
          message.ack();
          continue;
        }
        const report = await job("queue-fanout", () => fanOutAll(env, null));
        const failures = Object.values(report).filter((value) => fanoutFailure(value) !== null);
        logInfo("update.queue.done", { failed: failures.length });
        if (failures.length) {
          logWarn("update.queue.partial_failure", { failed: failures.length });
          await abortRun(env, cf, { error: `${failures.length} fan-out leg(s) failed` }).catch(() => {});
        }
        message.ack();
      } catch (error) {
        logError("update.queue.failed", { error: errMsg(error) });
        await abortRun(env, cf, { error: errMsg(error) }).catch(() => {});
        message.retry();
      }
    }
  },

  async scheduled(controller, env) {
    const cf = { token: env.CLOUDFLARE_ACCOUNT_TOKEN, accountId: env.CLOUDFLARE_ACCOUNT_ID };
    try {
      // Emergency stop: the scheduled redeploy is skipped while stopped.
      if (await isStopped(cf)) {
        logInfo("update.scheduled.skipped", { reason: "account_stopped" });
        return;
      }
      await job("scheduled-worker-update", () => runAll(env));
    } catch (error) {
      logError("update.scheduled.failed", { error: errMsg(error) });
      await abortRun(env, cf, { error: errMsg(error) }).catch(() => {});
      throw error;
    }
  },
};
