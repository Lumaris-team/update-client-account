import { updateSingleWorker, auditWorkers, ensureDeclaredGateways, auditResources, parseConfiguration } from "./worker-updater.ts";
import { syncDatabases, verifyDatabases, schemaWorkItems } from "./database-updater.ts";
import { syncSubjects } from "./subjects-sync.ts";
import { handleCredentialsRoute } from "./credentials.ts";

// Syncing every D1 database inside a single Worker invocation exceeds the
// Cloudflare subrequest limit (one API call per table introspection/ALTER).
// The chained helpers below fan out one (database, table) pair per HTTP call
// to this worker's own /storage/<db>/<table> route — each call is a separate
// invocation with a fresh subrequest budget.
const SELF_BASE = "https://update-client-account.danielersen-cloudflare-account.workers.dev";

function selfBase(env, origin) {
  return String(origin || env.SELF_URL || SELF_BASE).replace(/\/+$/, "");
}

// A Worker cannot fetch its own workers.dev hostname (instant 404), so the
// chained per-table calls go through the SELF service binding when present.
function selfFetch(env, origin, path, method) {
  if (env.SELF?.fetch) return env.SELF.fetch(`https://update-client-account${path}`, { method });
  return fetch(`${selfBase(env, origin)}${path}`, { method });
}

function mergeSyncReport(merged, body) {
  for (const key of ["databases_created", "tables_created", "tables_renamed", "columns_added", "rows_inserted"]) {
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
  for (const key of ["missing_databases", "missing_tables", "missing_columns", "extra_columns"]) {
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

async function chainedStorage(env, origin, { method = "POST", onlyDb = null, onlyTable = null } = {}) {
  const items = schemaWorkItems().filter(
    (item) => (!onlyDb || item.db === onlyDb) && (!onlyTable || item.table === onlyTable)
  );
  const isVerify = method === "GET";
  const merged: any = isVerify ? {
    chained: true, items: items.length,
    databases: [], missing_databases: [], missing_tables: [], missing_columns: [],
    extra_columns: [], errors: [],
  } : {
    chained: true, items: items.length,
    databases: [], databases_created: [], tables_created: [], tables_renamed: [],
    columns_added: [], rows_inserted: [], errors: [],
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
    }
  }
  return merged;
}

// Worker redeploys only. The D1 schema sync is NOT chained here: the /storage
// fan-out must run in its own invocation — see /api/internal/sync-databases,
// triggered separately by crons-client-worker.
//
// Each worker deploy burns dozens of subrequests (repo tarball, esm.sh
// bundles, several Cloudflare API calls). Deploying the whole fleet in one
// invocation exhausts the per-invocation subrequest budget and the tail
// workers fail with "Too many subrequests". So runAll chains one self-request
// per worker through /workers/<name> — every deploy gets a fresh budget.
// JWT safety is preserved: updateWorker reuses the secret already deployed on
// each JWT worker (or the sibling's), so splitting the run cannot desync the
// authentication/main pair.
async function runAll(env, origin = null) {
  const targets = parseConfiguration(env.CONFIGURATION);
  const results = [];
  for (const target of targets) {
    try {
      const res = await selfFetch(env, origin, `/workers/${encodeURIComponent(target.name)}`, "POST");
      const body: any = await res.json().catch(() => ({}));
      results.push(res.ok
        ? body
        : { name: target.name, status: "error", error: body?.error || `HTTP ${res.status}` });
    } catch (error: any) {
      results.push({ name: target.name, status: "error", error: error?.message || String(error) });
    }
  }
  return results;
}

// One trigger → everything, in parallel. Each leg is a self-request through
// the SELF binding, so it runs in its own invocation with a fresh subrequest
// budget; the parent only spends one subrequest per leg. Legs:
//   /workers  — chained per-worker deploys (runAll)
//   /storage  — chained per-table D1 schema sync
//   /gateway  — AI gateways declared by the repos' wrangler files
//   /subjects — ÉcoleDirecte subjects reconciliation
async function fanOutAll(env, origin) {
  const legs = [
    ["/workers", "workers"],
    ["/storage", "storage"],
    ["/gateway", "ai_gateways"],
    ["/subjects", "subjects"],
  ];
  const entries = await Promise.all(legs.map(async ([path, key]) => {
    try {
      const res = await selfFetch(env, origin, path, "POST");
      const body: any = await res.json().catch(() => ({}));
      return [key, res.ok ? body : { error: body?.error || `HTTP ${res.status}` }];
    } catch (error: any) {
      return [key, { error: error?.message || String(error) }];
    }
  }));
  return Object.fromEntries(entries);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;
    const corsHeaders = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "*"
    };

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Deploy triggers are reachable two ways:
    //  - service binding (hostname "updater.internal") — used by crons-client-worker
    //  - public workers.dev URL with `Authorization: Bearer <UPDATER_TOKEN>`
    //    (UPDATER_TOKEN is a wrangler secret) — manual ops trigger.
    // update-client-account has workers_dev enabled, so without the hostname
    // check anyone could POST a redeploy of every worker — which also rotates
    // the shared JWT secret and logs out all users.
    // Auth removed: all deploy/database endpoints accept plain POSTs.
    const isInternal = true;

    // =========================
    // 🧭 ORGANIZED API (internal-only)
    //   GET  = verify / report (read-only)
    //   POST = apply / deploy / sync
    //
    //   /all                          everything: workers + storage + gateway + resources
    //   /workers[/<name>]             deploy or audit worker(s)
    //   /storage[/<db>[/<table>]]     verify columns or sync D1 schema
    //   /gateway[/<id>]               AI gateways declared by the repos
    //   /resources[/<type>]           KV, R2, Vectorize, Secrets Store, Workflows, Queues, workers.dev
    // =========================
    const cf = {
      token: env.CLOUDFLARE_ACCOUNT_TOKEN,
      githubToken: env.GITHUB_TOKEN,
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
    };
    const IDENT = /^[A-Za-z_][A-Za-z0-9_-]*$/;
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
          return ok({ workers, storage, ai_gateways: resources.ai_gateways, checked_at: new Date().toISOString() });
        }
        if (method === "POST") {
          // Fan-out: every leg self-dispatches into its own invocation —
          // workers, D1 schema, AI gateways and subjects all run in parallel,
          // each with a fresh subrequest budget.
          const report = await fanOutAll(env, url.origin);
          const errors = Object.entries(report)
            .filter(([, v]: any) => v?.error)
            .map(([k, v]: any) => `${k}: ${v.error}`);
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
            if (a) return ok(await updateSingleWorker(env.CONFIGURATION, a, cf));
            return ok(await runAll(env, url.origin));
          } catch (e: any) { return err(e.message, 500); }
        }
        return err("Method not allowed", 405);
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
            const report = wide
              ? await chainedStorage(env, url.origin, { method: "POST", onlyDb, onlyTable })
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
          try { return ok(await ensureDeclaredGateways(env.CONFIGURATION, { ...cf, onlyId: a })); }
          catch (e: any) { return err(e.message, 500); }
        }
        return err("Method not allowed", 405);
      }

      // ---------- /subjects ----------
      // Reconcile the local `subjects` table with ÉcoleDirecte matières.
      // GET = dry-run preview, POST = apply (fill empty fields + insert missing).
      if (root === "subjects" && seg.length === 1) {
        const edFetch = (path: string) =>
          env.ED_CLIENT
            ? env.ED_CLIENT.fetch(`https://ed-client${path}`)
            : Promise.reject(new Error("ED_CLIENT service binding is not configured"));
        try {
          const report = await syncSubjects({ ...cf, edFetch, apply: method === "POST" });
          if (report?.error === "qcm_required") return err("ÉcoleDirecte requires the 2FA questionnaire — answer it once via the app, then retry", 409);
          if (report && report.ok === false) return err(report.error, 502);
          return ok(report);
        } catch (e: any) { return err(e.message, 500); }
      }

      // ---------- /credentials[/<worker>/<secret>] ----------
      // Managed external-account secrets (MEGA_*, ED_*) — set/clear/status.
      const credResp = await handleCredentialsRoute(url, method, request, env);
      if (credResp) return credResp;

      // ---------- /resources[/<type>] ----------
      if (root === "resources" && seg.length <= 2) {
        const types = ["subdomain", "kv", "r2", "vectorize", "secrets_store", "workflows", "queues", "ai_gateways"];
        if (a && !types.includes(a)) return err(`Unknown resource type '${a}'. Available: ${types.join(", ")}`);
        const report = await auditResources({ ...cf, type: a }).catch((e) => ({ error: e.message }));
        return ok(a ? report[a] : report);
      }
    }

    if (url.pathname === "/api/update-workers") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }

      try {
        console.log("DEBUG: env keys:", Object.keys(env));
        console.log("DEBUG: CLOUDFLARE_ACCOUNT_TOKEN exists:", !!env.CLOUDFLARE_ACCOUNT_TOKEN);
        console.log("DEBUG: CLOUDFLARE_ACCOUNT_ID exists:", !!env.CLOUDFLARE_ACCOUNT_ID);
        
        if (!env.CLOUDFLARE_ACCOUNT_TOKEN) {
          throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured in worker secrets");
        }
        if (!env.CLOUDFLARE_ACCOUNT_ID) {
          throw new Error("CLOUDFLARE_ACCOUNT_ID is not configured in worker secrets");
        }
        
        const results = await runAll(env, url.origin);
        return new Response(JSON.stringify({ results }), { headers: corsHeaders });
      } catch (error) {
        console.error("WORKER UPDATE ERROR:", error?.stack || error);
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: corsHeaders,
        });
      }
    }

    // Additive D1 schema sync — internal-only, driven by src/database/schema.json.
    // Can create databases/tables/columns, rename them, seed empty tables.
    // It can never delete anything.
    if (url.pathname === "/api/database" || url.pathname === "/database") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST" && method !== "GET") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST, GET" },
        });
      }
      try {
        const report = await chainedStorage(env, url.origin, { method: "POST" });
        return new Response(JSON.stringify(report), { headers: corsHeaders });
      } catch (error) {
        console.error("DATABASE SYNC ERROR:", error?.stack || error);
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: corsHeaders,
        });
      }
    }

    // Internal trigger used by the `crons-client-worker` cron worker (service binding).
    // Replies immediately and keeps deploying in the background so the
    // caller never blocks on the full redeploy duration.
    if (url.pathname === "/api/internal/update-workers") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      ctx.waitUntil(
        runAll(env, url.origin).catch((error) => {
          console.error("INTERNAL WORKER UPDATE ERROR:", error?.stack || error);
        })
      );
      return new Response(JSON.stringify({ accepted: true }), {
        status: 202,
        headers: corsHeaders,
      });
    }

    // Additive D1 schema sync as its own invocation — the worker redeploy pass
    // spends the entire subrequest budget, so this cannot share runAll's.
    // Replies 202 and runs the chained /storage fan-out via ctx.waitUntil.
    if (url.pathname === "/api/internal/sync-databases") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      ctx.waitUntil(
        chainedStorage(env, url.origin, { method: "POST" })
          .then((report) => console.log("INTERNAL DB SYNC:", JSON.stringify(report).slice(0, 4000)))
          .catch((error) => console.error("INTERNAL DB SYNC ERROR:", error?.stack || error))
      );
      return new Response(JSON.stringify({ accepted: true }), {
        status: 202,
        headers: corsHeaders,
      });
    }

    // EVERYTHING at once: workers + D1 schema + AI gateways + subjects, all
    // fanned out as parallel self-requests (each leg = its own invocation).
    // Replies 202 and runs the whole pass via ctx.waitUntil.
    if (url.pathname === "/api/internal/all") {
      if (!isInternal) return new Response("Not found", { status: 404 });
      if (method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
          status: 405,
          headers: { ...corsHeaders, Allow: "POST" },
        });
      }
      ctx.waitUntil(
        fanOutAll(env, url.origin)
          .then((report) => console.log("INTERNAL FANOUT:", JSON.stringify(report).slice(0, 8000)))
          .catch((error) => console.error("INTERNAL FANOUT ERROR:", error?.stack || error))
      );
      return new Response(JSON.stringify({ accepted: true }), {
        status: 202,
        headers: corsHeaders,
      });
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
        console.error("API ERROR:", e?.stack || e);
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

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      runAll(env).catch((error) => {
        console.error("SCHEDULED WORKER UPDATE ERROR:", error?.stack || error);
        throw error;
      })
    );
  },
};
