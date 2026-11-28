import { updateWorkers } from "./worker-updater.js";
import { syncDatabases } from "./database-updater.js";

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

    // Both deploy triggers are internal-only: they are reached exclusively
    // through the UPDATER service binding (hostname "updater.internal").
    // update-client-account has workers_dev enabled, so without this check
    // anyone could POST a redeploy of every worker — which also rotates the
    // shared JWT secret and logs out all users.
    const isInternal = url.hostname === "updater.internal";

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
