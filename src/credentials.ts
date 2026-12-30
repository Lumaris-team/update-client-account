// Managed external-account credentials (MEGA + AI provider tokens).
//
// Secrets stay exactly where they already live: plain `secret_text`
// bindings on the target workers — the same place `wrangler secret put`
// and the Cloudflare dashboard write. Nothing is mirrored into Secret
// Store or vars, so worker redeploys keep working untouched
// (worker-updater inherits undeclared bindings).
//
// Secret values can never be read back through the API — GET only reports
// which managed secrets are set. POST sets a value, DELETE clears it.
//
// Routes (internal-only, like the rest of this worker):
//   GET    /credentials                    → status of every managed secret
//   PUT    /credentials/<worker>/<secret>  → body { "value": "…" } sets it
//   DELETE /credentials/<worker>/<secret>  → clears it
//   PUT    /credentials/store/<secret>     → body { "value": "…" } updates a
//                                            whitelisted Secrets Store secret
//
// The internal service only accepts explicitly managed credential names.

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

const MANAGED = {
  "mega-client-worker": ["MEGA_EMAIL", "MEGA_PASSWORD"],
  "ai-client-worker": ["GEMINI_API_TOKEN", "GROQ_API_TOKEN", "OPENROUTER_API_TOKEN", "OPENAI_API_TOKEN", "ANTHROPIC_API_TOKEN", "HACKCLUB_API_TOKEN"],
};

// Secrets Store secrets (bindings `secrets_store_secrets`), read live by the
// worker on each call — updating them needs no redeploy.
const STORE_MANAGED = ["MAIN_PASSWORD", "PARENTS_PASSWORD", "USER_FIRST_NAME"];

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

function headers(token, json = false) {
  const h = { Authorization: `Bearer ${token}` };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

async function cfFetch(url, options = {}, fetchImpl = fetch) {
  const res = await fetchImpl(url, options);
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    const msg = body?.errors?.[0]?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return body?.result ?? body;
}

function scriptBase(accountId, worker) {
  return `${CLOUDFLARE_API}/accounts/${accountId}/workers/scripts/${encodeURIComponent(worker)}`;
}

async function listSecrets(accountId, token, worker, fetchImpl) {
  const result = await cfFetch(`${scriptBase(accountId, worker)}/secrets`, { headers: headers(token) }, fetchImpl);
  return Array.isArray(result) ? result : [];
}

export async function credentialsStatus({ accountId, token, fetchImpl = fetch }: any) {
  const out: any = {};
  const errors: any = {};
  await Promise.all(Object.entries(MANAGED).map(async ([worker, names]) => {
    try {
      const present = new Set((await listSecrets(accountId, token, worker, fetchImpl)).map((s: any) => s.name));
      out[worker] = Object.fromEntries(names.map((n) => [n, { set: present.has(n) }]));
    } catch (e: any) {
      errors[worker] = "status_unavailable";
      out[worker] = Object.fromEntries(names.map((n) => [n, { set: null }]));
    }
  }));
  return { credentials: out, ...(Object.keys(errors).length ? { errors } : {}) };
}

export async function setCredential({ accountId, token, worker, name, value, fetchImpl = fetch }: any) {
  if (!MANAGED[worker]?.includes(name)) {
    throw Object.assign(new Error(`Secret '${name}' is not managed on '${worker}'`), { status: 400 });
  }
  if (typeof value !== "string" || !value.length) {
    throw Object.assign(new Error("A non-empty string 'value' is required"), { status: 400 });
  }
  await cfFetch(`${scriptBase(accountId, worker)}/secrets`, {
    method: "PUT",
    headers: headers(token, true),
    body: JSON.stringify({ name, text: value, type: "secret_text" }),
  }, fetchImpl);
  return { worker, name, set: true };
}

export async function deleteCredential({ accountId, token, worker, name, fetchImpl = fetch }: any) {
  if (!MANAGED[worker]?.includes(name)) {
    throw Object.assign(new Error(`Secret '${name}' is not managed on '${worker}'`), { status: 400 });
  }
  await cfFetch(`${scriptBase(accountId, worker)}/secrets/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: headers(token),
  }, fetchImpl);
  return { worker, name, set: false };
}

export async function setStoreSecret({ accountId, token, name, value, fetchImpl = fetch }: any) {
  if (!STORE_MANAGED.includes(name)) {
    throw Object.assign(new Error(`Secrets Store secret '${name}' is not managed`), { status: 400 });
  }
  if (typeof value !== "string" || !value.length) {
    throw Object.assign(new Error("A non-empty string 'value' is required"), { status: 400 });
  }
  const root = `${CLOUDFLARE_API}/accounts/${accountId}/secrets_store/stores`;
  const stores = await cfFetch(root, {headers:headers(token)}, fetchImpl);
  if (!Array.isArray(stores) || stores.length !== 1 || !stores[0]?.id) {
    throw new Error("Account secret store unavailable or ambiguous");
  }
  const base = `${root}/${encodeURIComponent(stores[0].id)}/secrets`;
  const list: any = await cfFetch(base, { headers: headers(token) }, fetchImpl);
  const existing = (Array.isArray(list) ? list : []).find((s: any) => s.name === name);
  if (!existing?.id) {
    throw Object.assign(new Error(`Secret '${name}' not found in the Secrets Store`), { status: 404 });
  }
  await cfFetch(`${base}/${encodeURIComponent(existing.id)}`, {
    method: "PATCH",
    headers: headers(token, true),
    body: JSON.stringify({ value }),
  }, fetchImpl);
  return { store: true, name, set: true };
}

// Route helper for index.ts — returns a Response or null when the path is
// not a credentials route.
export async function handleCredentialsRoute(url, method, request, env, fetchImpl = fetch) {
  const seg = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (seg[0] !== "credentials") return null;
  const json = (body: any, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", "Cache-Control":"no-store" },
    });
  const fail = (e: any) => json({ error: e?.message || String(e) }, e?.status || 500);

  if (!env.CLOUDFLARE_ACCOUNT_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
    return json({ error: "Cloudflare credentials are not configured on the updater" }, 500);
  }
  const cfEnv = { accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_ACCOUNT_TOKEN };

  try {
    // GET /credentials
    if (seg.length === 1 && method === "GET") {
      return json(await credentialsStatus({ ...cfEnv, fetchImpl }));
    }
    // PUT /credentials/store/<secret>
    if (seg.length === 3 && seg[1] === "store" && IDENT.test(seg[2])) {
      if (method !== "PUT" && method !== "POST") return json({ error: "Method not allowed" }, 405);
      const body: any = await request.json().catch(() => ({}));
      return json(await setStoreSecret({ ...cfEnv, name: seg[2], value: body?.value, fetchImpl }));
    }
    // PUT|DELETE /credentials/<worker>/<secret>
    // Worker names contain hyphens: match the managed list, not IDENT.
    if (seg.length === 3 && Object.hasOwn(MANAGED, seg[1]) && IDENT.test(seg[2])) {
      const [worker, name] = [seg[1], seg[2]];
      if (method === "DELETE") {
        return json(await deleteCredential({ ...cfEnv, worker, name, fetchImpl }));
      }
      if (method === "PUT" || method === "POST") {
        const body: any = await request.json().catch(() => ({}));
        if (body?.value === null || body?.value === "") {
          return json(await deleteCredential({ ...cfEnv, worker, name, fetchImpl }));
        }
        return json(await setCredential({ ...cfEnv, worker, name, value: body?.value, fetchImpl }));
      }
      return json({ error: "Method not allowed" }, 405);
    }
    return json({ error: "Unknown credentials route" }, 404);
  } catch (e: any) {
    return fail(e);
  }
}
