import { updateWorkers, updateSingleWorker, auditWorkers, ensureDeclaredGateways, auditResources } from "./worker-updater.ts";
import { syncDatabases, verifyDatabases } from "./database-updater.ts";
import { syncSubjects } from "./subjects-sync.ts";

// Worker redeploys + additive D1 schema sync in one pass.
async function runAll(env) {
  const results = await updateWorkers(env.CONFIGURATION, {
    token: env.CLOUDFLARE_ACCOUNT_TOKEN,
    githubToken: env.GITHUB_TOKEN,
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
  });
  try {
    results.push({
      name: "d1-databases",
      status: "ok",
      report: await syncDatabases({
        token: env.CLOUDFLARE_ACCOUNT_TOKEN,
        accountId: env.CLOUDFLARE_ACCOUNT_ID,
      }),
    });
  } catch (error) {
    results.push({ name: "d1-databases", status: "error", error: error.message });
  }
  return results;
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
    const updaterToken = env.UPDATER_TOKEN;
    const isInternal =
      url.hostname === "updater.internal" ||
      (!!updaterToken && request.headers.get("Authorization") === `Bearer ${updaterToken}`);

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
          const [workers, storage, resources] = await Promise.all([
            auditWorkers(env.CONFIGURATION, cf).catch((e) => ({ error: e.message })),
            verifyDatabases(cf).catch((e) => ({ error: e.message })),
            auditResources({ ...cf, type: "ai_gateways" }).catch((e) => ({ error: e.message })),
          ]);
          return ok({ workers, storage, ai_gateways: resources.ai_gateways, checked_at: new Date().toISOString() });
        }
        if (method === "POST") {
          const results: any = { workers: null, storage: null, ai_gateways: null, errors: [] };
          try { results.workers = await updateWorkers(env.CONFIGURATION, cf); }
          catch (e: any) { results.errors.push(`workers: ${e.message}`); }
          try { results.storage = await syncDatabases(cf); }
          catch (e: any) { results.errors.push(`storage: ${e.message}`); }
          try { results.ai_gateways = await ensureDeclaredGateways(env.CONFIGURATION, cf); }
          catch (e: any) { results.errors.push(`ai_gateways: ${e.message}`); }
          try {
            results.subjects = await syncSubjects({
              ...cf,
              apply: true,
              edFetch: (path: string) =>
                env.ED_CLIENT
                  ? env.ED_CLIENT.fetch(`https://ed-client${path}`)
                  : Promise.reject(new Error("ED_CLIENT service binding is not configured")),
            });
          }
          catch (e: any) { results.errors.push(`subjects: ${e.message}`); }
          return ok(results);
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
            return ok(await updateWorkers(env.CONFIGURATION, cf));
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
        if (method === "GET") {
          try {
            const report = await verifyDatabases({ ...cf, onlyDb, onlyTable });
            if (onlyDb && !report.databases.length) return err(`Unknown database '${onlyDb}'`, 404);
            if (onlyTable && !report.databases.some((d: any) => d.tables.length)) {
              return err(`Unknown table '${onlyDb}.${onlyTable}'`, 404);
            }
            return ok(report);
          } catch (e: any) { return err(e.message, 500); }
        }
        if (method === "POST") {
          try { return ok(await syncDatabases({ ...cf, onlyDb, onlyTable })); }
          catch (e: any) { return err(e.message, 500); }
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
        
        const results = await runAll(env);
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
        const report = await syncDatabases({
          token: env.CLOUDFLARE_ACCOUNT_TOKEN,
          accountId: env.CLOUDFLARE_ACCOUNT_ID,
        });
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
        runAll(env).catch((error) => {
          console.error("INTERNAL WORKER UPDATE ERROR:", error?.stack || error);
        })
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
