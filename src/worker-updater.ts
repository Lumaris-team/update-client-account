import * as babel from "@babel/standalone";
import { logWarn, errMsg } from "./log.ts";

const GITHUB_API = "https://api.github.com";
const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
const MAX_FILES = 100;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
// Files pulled from the repo tarball. .ts/.tsx are collected so they can be
// transpiled before upload — the Workers API only accepts plain JS modules.
const SOURCE_EXTENSIONS = new Set([".js", ".mjs", ".ts", ".tsx", ".json", ".txt"]);
const DEPENDENCY_EXTENSIONS = new Set([".js", ".mjs", ".ts", ".tsx"]);
// Only these are uploaded as worker modules (after TS transpilation).
const MODULE_EXTENSIONS = new Set([".js", ".mjs"]);

function dependencyVersion(version) {
  return version.replace(/^[~^<>=\s]*/g, "").split(" ")[0];
}

async function bundleDependencies(contents, packageJson, fetchImpl) {
  const sourceFiles = [...contents.entries()]
    .filter(([path]) => DEPENDENCY_EXTENSIONS.has(path.slice(path.lastIndexOf("."))));
  const dependencies = packageJson?.dependencies || {};
  for (const [name, version] of Object.entries(dependencies)) {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const imported = sourceFiles.some(([, bytes]) =>
      new TextDecoder().decode(bytes).match(new RegExp(`(?:from|import\\s*\\()\\s*["']${escapedName}`))
    );
    if (!imported) continue;
    const entry = await fetchImpl(
      `https://esm.sh/${encodeURIComponent(name)}@${encodeURIComponent(dependencyVersion(version))}?bundle&target=es2022`
    );
    if (!entry.ok) throw new Error(`Cannot bundle npm dependency ${name} (${entry.status})`);
    const entryText = await entry.text();
    const bundlePath = entryText.match(/from ["'](\/[^"']+\.m?js)["']/)?.[1];
    const bundleResponse = await fetchImpl(bundlePath ? `https://esm.sh${bundlePath}` : entry.url);
    if (!bundleResponse.ok) throw new Error(`Cannot download npm bundle ${name} (${bundleResponse.status})`);
    const dependencyBytes = new Uint8Array(await bundleResponse.arrayBuffer());
    const dependencyFile = name.replace(/[^A-Za-z0-9._-]/g, "_") + ".mjs";
    for (const [path, bytes] of sourceFiles) {
      const text = new TextDecoder().decode(bytes);
      if (!new RegExp(`(?:from|import\\s*\\()\\s*["']${escapedName}["']`).test(text)) continue;
      const directory = path.slice(0, path.lastIndexOf("/"));
      const dependencyPath = `${directory}/${dependencyFile}`;
      contents.set(dependencyPath, dependencyBytes);
      contents.set(path, new TextEncoder().encode(text.replace(
        new RegExp(`(["'])${escapedName}\\1`, "g"), `$1./${dependencyFile}$1`
      )));
    }
  }
  return contents;
}

// Transpiles every .ts/.tsx file under src/ to plain .js (sucrase, types only —
// no bundling) and rewrites relative import specifiers so they keep resolving:
//   "./x.ts" / "./x.tsx"  → "./x.js"
//   "./x.js"              → unchanged (now resolves to the transpiled module)
//   "./x.json"            → unchanged (consumers must import the .ts twin)
// cloudflare:* and bare specifiers are left untouched (bundled earlier or
// provided by the Workers runtime).
const RELATIVE_SPECIFIER = /((?:\bfrom\s+|\bimport\s*\(\s*|\bexport\s[^'"]*?\bfrom\s+|\bimport\s+))["'](\.{1,2}\/[^"']+)["']/g;

function transpileTypeScript(contents, assetsDirectory) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  for (const [path, bytes] of [...contents.entries()]) {
    if (!path.startsWith("src/") || path.startsWith(`${assetsDirectory}/`)) continue;
    const ext = path.slice(path.lastIndexOf("."));
    if (ext !== ".ts" && ext !== ".tsx") continue;
    let code = decoder.decode(bytes);
    // @babel/standalone: browser-safe, no Node builtins (unlike sucrase whose
    // esm.sh bundle imports node/buffer.mjs — rejected by the Workers runtime).
    code = babel.transform(code, {
      filename: path,
      presets: ext === ".tsx"
        ? [["typescript", { isTSX: true, allExtensions: true }]]
        : ["typescript"],
      babelrc: false,
      configFile: false,
    }).code;
    code = code.replace(RELATIVE_SPECIFIER, (match, prefix, specifier) => {
      const rewritten = specifier.replace(/\.tsx?$/, ".js");
      return `${prefix}"${rewritten}"`;
    });
    contents.delete(path);
    contents.set(path.replace(/\.tsx?$/, ".js"), encoder.encode(code));
  }
  return contents;
}

function repositoryParts(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error("Each repository must be a GitHub repository URL");
  }
  const match = value.trim().match(
    /^(?:https?:\/\/github\.com\/|git@github\.com:)([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/
  );
  if (!match) throw new Error(`Unsupported GitHub repository URL: ${value}`);
  return { owner: match[1], repo: match[2] };
}

export function parseRepositoryUrl(value) {
  return repositoryParts(value);
}

export function parseConfiguration(configuration): any {
  if (typeof configuration !== "string" || configuration.trim() === "") {
    throw new Error("CONFIGURATION is missing or empty");
  }

  let source = configuration.trim().replace(/^\uFEFF/, "");
  if (source.startsWith("'") && source.endsWith("'")) {
    source = source.slice(1, -1);
  }

  let parsed;
  try {
    parsed = JSON.parse(source);
    if (typeof parsed === "string") parsed = JSON.parse(parsed.trim());
  } catch {
    throw new Error("CONFIGURATION must contain valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("CONFIGURATION must be a JSON object");
  }

  return Object.entries(parsed).map(([name, value]) => {
    const target: any = typeof value === "string" ? { repository: value } : value;
    if (!target || typeof target !== "object") {
      throw new Error(`Configuration for ${name} must be a repository URL or object`);
    }
    const repository = target.repository || target.url;
    const parts = repositoryParts(repository);
    return {
      name,
      ...parts,
      branch: target.branch,
      worker: target.worker || name,
      accountId: target.accountId,
      assetsDirectory: target.assetsDirectory || "src/frontend",
      mainModule: target.mainModule || "src/index.js",
    };
  });
}

/** Preserve configured order while placing security dependencies first. */
export function orderSecurityWorkers(targets: any[]) {
  const priority = new Map<string, number>([
    ["security-client-worker", 0],
    ["authentication-client-worker", 1],
    ["mega-client-worker", 2],
    ["main-client-worker", 3],
  ]);
  return targets.map((target, index) => ({ target, index }))
    .sort((a, b) => {
      const pa = priority.get(a.target.name), pb = priority.get(b.target.name);
      if (pa === undefined && pb === undefined) return a.index - b.index;
      if (pa === undefined) return 1;
      if (pb === undefined) return -1;
      return pa - pb || a.index - b.index;
    })
    .map(({ target }) => target);
}

function tomlValue(value) {
  const trimmed = value.trim().replace(/,$/, "");
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) return JSON.parse(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed.slice(1, -1).split(",").map((item) => tomlValue(item)).filter((item) => item !== "");
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return Object.fromEntries(trimmed.slice(1, -1).split(",").map((item) => {
      const [key, ...parts] = item.split("=");
      return [key.trim(), tomlValue(parts.join("="))];
    }));
  }
  const number = Number(trimmed);
  return Number.isNaN(number) ? trimmed : number;
}

export function parseWranglerToml(source): any {
  const config: any = { vars: {}, kv_namespaces: [], d1_databases: [], workflows: [] };
  let section = "";
  let current = null;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, "").trim();
    if (!line) continue;
    const arrayTable = line.match(/^\[\[([^\]]+)\]\]$/);
    const table = arrayTable || line.match(/^\[([^\]]+)\]$/);
    if (table) {
      section = table[1];
      current = arrayTable ? {} : null;
      if (arrayTable && section === "kv_namespaces") config.kv_namespaces.push(current);
      if (arrayTable && section === "d1_databases") config.d1_databases.push(current);
      if (arrayTable && section === "workflows") config.workflows.push(current);
      if (arrayTable && section === "migrations") {
        config.migrations = config.migrations || [];
        config.migrations.push(current);
      }
      continue;
    }
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    const value = tomlValue(line.slice(separator + 1));
    if (section === "vars" || section === "env.production.vars") config.vars[key] = value;
    else if (current) current[key] = value;
    else if (!section) config[key] = value;
    else config[section] = { ...(config[section] || {}), [key]: value };
  }
  return config;
}

export function parseWranglerJsonc(source) {
  const json = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(json);
}

function tarText(bytes, start, length) {
  return new TextDecoder().decode(bytes.subarray(start, start + length)).replace(/\0.*$/, "");
}

async function readArchive(response) {
  if (!response.ok || !response.body) {
    throw new Error(`Cannot download repository archive (${response.status})`);
  }
  const decompressed = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip"))
  ).arrayBuffer();
  const bytes = new Uint8Array(decompressed);
  const contents = new Map();
  for (let offset = 0; offset + 512 <= bytes.length;) {
    const name = tarText(bytes, offset, 100);
    if (!name) break;
    const size = parseInt(tarText(bytes, offset + 124, 12).trim() || "0", 8);
    const dataStart = offset + 512;
    if (name && size >= 0) contents.set(name.slice(name.indexOf("/") + 1), bytes.slice(dataStart, dataStart + size));
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return contents;
}

function existingBindings(settings) {
  const bindings = settings?.bindings ||
    settings?.resources?.bindings ||
    settings?.metadata?.bindings ||
    settings?.result?.bindings ||
    settings?.result?.resources?.bindings ||
    settings?.result?.settings?.bindings ||
    settings?.result?.metadata?.bindings ||
    settings?.result?.metadata?.resources?.bindings;
  return Array.isArray(bindings) ? bindings : [];
}

/** Key that signs the temporary access of the Lumaris team. Created once. */
function ensureAdminSessionKey(repository: any, target: any, previousSettings: any) {
  if (target.worker !== "admin-client-worker" ||
      existingBindings(previousSettings).some((binding) => binding.name === "ADMIN_SESSION_KEY" && binding.type === "secret_text")) return;
  repository.wrangler.secret_texts = [
    ...(repository.wrangler.secret_texts || []),
    { name: "ADMIN_SESSION_KEY", text: crypto.randomUUID() + crypto.randomUUID() },
  ];
}

export function ensureAIProviderEncryptionKey(repository: any, target: any, previousSettings: any) {
  if (target.worker !== "ai-client-worker" ||
      existingBindings(previousSettings).some((binding) =>
        binding.name === "AI_PROVIDER_ENCRYPTION_KEY" && binding.type === "secret_text")) return repository;
  repository.wrangler.secret_texts = [
    ...(repository.wrangler.secret_texts || []).filter((binding: any) => binding.name !== "AI_PROVIDER_ENCRYPTION_KEY"),
    { name: "AI_PROVIDER_ENCRYPTION_KEY", text: crypto.randomUUID() + crypto.randomUUID() },
  ];
  return repository;
}

// Mirrors wrangler's getMigrationsToUpload: compares the configured migration
// tags against the tag of the currently deployed script and only sends the
// steps that have not been applied yet.
function migrationsPayload(migrations, deployedTag) {
  if (!Array.isArray(migrations) || !migrations.length) return undefined;
  const newTag = migrations[migrations.length - 1].tag;
  let start = 0;
  let oldTag;
  if (deployedTag) {
    const index = migrations.findIndex((migration) => migration.tag === deployedTag);
    if (index === migrations.length - 1) return undefined;
    if (index !== -1) start = index + 1;
    oldTag = deployedTag;
  }
  return {
    ...(oldTag ? { old_tag: oldTag } : {}),
    new_tag: newTag,
    steps: migrations.slice(start).map(({ tag: _tag, ...step }) => step),
  };
}

export function workerMetadata(target: any, wrangler: any, assetToken?: any, settings?: any, deployedMigrationTag?: any) {
  const bindings = [];
  for (const [name, text] of Object.entries(wrangler.vars || {})) {
    const value = name === "CLOUDFLARE_ACCOUNT_ID" && target.accountId ? target.accountId : text;
    bindings.push({ name, type: "plain_text", text: String(value) });
  }
  for (const binding of wrangler.kv_namespaces || []) {
    if (!binding.binding || !binding.id) throw new Error("Every KV binding needs binding and id");
    bindings.push({ name: binding.binding, type: "kv_namespace", namespace_id: binding.id });
  }
  for (const binding of wrangler.d1_databases || []) {
    if (!binding.binding || !binding.database_id) {
      throw new Error("Every D1 binding needs binding and database_id");
    }
    bindings.push({ name: binding.binding, type: "d1", id: binding.database_id });
  }
  for (const binding of wrangler.vectorize || []) {
    if (!binding.binding || !binding.index_name) {
      throw new Error("Every Vectorize binding needs binding and index_name");
    }
    bindings.push({ name: binding.binding, type: "vectorize", index_name: binding.index_name });
  }
  for (const binding of wrangler.workflows || []) {
    if (!binding.binding || !binding.name) throw new Error("Every Workflow binding needs binding and name");
    bindings.push({
      name: binding.binding,
      type: "workflow",
      workflow_name: binding.name,
      script_name: target.worker,
    });
  }
  for (const binding of wrangler.secret_texts || []) {
    if (!binding.name || typeof binding.text !== "string") {
      throw new Error("Every secret text binding needs name and text");
    }
    // Older AI manifests requested a copy of the account management token.
    // Never distribute a deployment credential to a target script.
    if (binding.text === "" || binding.text.includes("__UPDATER_TOKEN__")) continue;
    bindings.push({ type: "secret_text", name: binding.name, text: binding.text });
  }
  for (const binding of wrangler.secrets_store_secrets || []) {
    if (!binding.binding || !binding.store_id || !binding.secret_name) {
      throw new Error("Every Secret Store binding needs binding, store_id and secret_name");
    }
    bindings.push({
      name: binding.binding,
      type: "secrets_store_secret",
      store_id: binding.store_id,
      secret_name: binding.secret_name,
    });
  }
  for (const binding of wrangler.queues?.producers || []) {
    if (!binding.binding || !binding.queue) {
      throw new Error("Every queue producer binding needs binding and queue");
    }
    bindings.push({
      name: binding.binding,
      type: "queue",
      queue_name: binding.queue,
      ...(binding.delivery_delay ? { delivery_delay: binding.delivery_delay } : {}),
    });
  }
  for (const binding of wrangler.services || []) {
    if (!binding.binding || !binding.service) {
      throw new Error("Every service binding needs binding and service");
    }
    bindings.push({
      name: binding.binding,
      type: "service",
      service: binding.service,
      ...(binding.environment ? { environment: binding.environment } : {}),
      ...(binding.entrypoint ? { entrypoint: binding.entrypoint } : {}),
    });
  }
  for (const binding of wrangler.durable_objects?.bindings || []) {
    if (!binding.name || !binding.class_name) {
      throw new Error("Every Durable Object binding needs name and class_name");
    }
    bindings.push({
      name: binding.name,
      type: "durable_object_namespace",
      class_name: binding.class_name,
      ...(binding.script_name ? { script_name: binding.script_name } : {}),
    });
  }
  if (wrangler.ai?.binding) bindings.push({ name: wrangler.ai.binding, type: "ai" });
  if (assetToken) bindings.push({ name: "ASSETS", type: "assets" });
  const configuredNames = new Set(bindings.map(({ name }) => name));
  for (const binding of existingBindings(settings)) {
    if (target.worker === "ai-client-worker" && binding?.name === "CLOUDFLARE_API_TOKEN") continue;
    if (binding?.name === "AI_CF_API_TOKEN" && binding.type !== "secret_text") continue;
    if (binding?.name === "JWT_SECRET_KEY" &&
        (target.worker !== "authentication-client-worker" || binding.type !== "secret_text")) continue;
    if (binding?.name === "LUMAQUIZ_DIRECTORY_KEY" && binding.type === "plain_text") continue;
    if (binding?.name && !configuredNames.has(binding.name)) {
      bindings.push({ name: binding.name, type: "inherit" });
    }
  }

  const metadata: any = {
    main_module: target.mainModule,
    compatibility_date: wrangler.compatibility_date || "2026-07-19",
    bindings,
  };
  if (wrangler.compatibility_flags) metadata.compatibility_flags = wrangler.compatibility_flags;
  if (wrangler.observability) metadata.observability = wrangler.observability;
  // Durable Object class migrations (new_sqlite_classes, renamed_classes…).
  // The upload API expects an ActorMigrations object — {old_tag?, new_tag,
  // steps[]} — not the wrangler.toml array; only pending steps are sent.
  const migrations = migrationsPayload(wrangler.migrations, deployedMigrationTag);
  if (migrations) metadata.migrations = migrations;
  if (assetToken) {
    metadata.assets = {
      jwt: assetToken,
      config: {
        html_handling: wrangler.assets?.html_handling,
        run_worker_first: wrangler.assets?.run_worker_first,
      },
    };
  }

  return metadata;
}

async function requestJson(url, options = {}, fetchImpl = fetch): Promise<any> {
  const response = await fetchImpl(url, options);
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Request failed (${response.status}): ${body.slice(0, 300)}`);
  }
  return response.json();
}

// Same source wrangler uses to detect already-applied Durable Object
// migrations: the default environment's script migration_tag.
async function readMigrationTag(target, token, fetchImpl) {
  try {
    const response = await fetchImpl(
      `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/services/${encodeURIComponent(target.worker)}`,
      { headers: cloudflareHeaders(token) }
    );
    if (!response.ok) return null;
    const body: any = await response.json();
    return body?.result?.default_environment?.script?.migration_tag || null;
  } catch {
    return null;
  }
}

async function readLatestVersion(target, token, fetchImpl) {
  const listResponse = await fetchImpl(
    `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}/versions`,
    { headers: cloudflareHeaders(token) }
  );
  if (!listResponse.ok) return null;
  const listBody: any = await listResponse.json();
  // The versions list returns { result: { items: [...] } } — bindings only
  // appear on the per-version detail endpoint.
  const items = Array.isArray(listBody.result)
    ? listBody.result
    : listBody.result?.items;
  const latest = Array.isArray(items) ? items[0] : null;
  const versionId = latest?.id || latest?.version_id;
  if (!versionId) return latest || null;
  const detailResponse = await fetchImpl(
    `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}/versions/${encodeURIComponent(versionId)}`,
    { headers: cloudflareHeaders(token) }
  );
  if (!detailResponse.ok) return latest;
  const detailBody: any = await detailResponse.json();
  return detailBody.result || latest;
}

async function verifySecretStoreBindings(target, wrangler, token, latestVersion, fetchImpl) {
  const required = wrangler.secrets_store_secrets || [];
  if (!required.length) return;
  const bindings = existingBindings(latestVersion);
  if (!bindings.length) {
    throw new Error(
      `Cloudflare did not report bindings for ${target.worker}; expected MAIN_USERNAME and MAIN_PASSWORD`
    );
  }
  const names = new Set(bindings.map((binding) => binding.name));
  for (const binding of required) {
    if (!names.has(binding.binding)) {
      throw new Error(
        `Secret Store binding '${binding.binding}' was missing after deploying ${target.worker}`
      );
    }
  }
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "Lumaris-update-client-account",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function readRepository(target, githubToken, fetchImpl) {
  const branches = target.branch ? [target.branch] : ["main", "master"];
  let archive;
  let branch;
  for (const candidate of branches) {
    const archiveResponse = await fetchImpl(
      `https://codeload.github.com/${target.owner}/${target.repo}/tar.gz/refs/heads/${encodeURIComponent(candidate)}`
    );
    if (archiveResponse.ok) {
      archive = await readArchive(archiveResponse);
      branch = candidate;
      break;
    }
  }
  if (!archive) {
    throw new Error(
      `Cannot download public GitHub repository ${target.owner}/${target.repo}; configure its branch explicitly`
    );
  }
  const files = [...archive.entries()]
    .filter(([path]) => path === "wrangler.toml" || path === "wrangler.jsonc" || path === "package.json" || (
      (path.startsWith("src/") || path.startsWith(target.assetsDirectory)) &&
      (path.startsWith(`${target.assetsDirectory}/`) ||
        SOURCE_EXTENSIONS.has(path.slice(path.lastIndexOf("."))))
    ))
    .map(([path, bytes]) => ({ path, size: bytes.length, bytes }));
  if (files.length > MAX_FILES) {
    throw new Error(`The target contains ${files.length} files; the limit is ${MAX_FILES}`);
  }
  const contents = new Map();
  for (const file of files) {
    if (file.bytes.length > MAX_FILE_SIZE) {
      throw new Error(`File ${file.path} exceeds the ${MAX_FILE_SIZE} byte limit`);
    }
    contents.set(file.path, file.bytes);
  }
  const packageJsonFile = contents.get("package.json");
  const packageJson = packageJsonFile
    ? JSON.parse(new TextDecoder().decode(packageJsonFile))
    : null;
  await bundleDependencies(contents, packageJson, fetchImpl);
  const wranglerFile = contents.get("wrangler.jsonc") || contents.get("wrangler.toml");
  if (!wranglerFile) throw new Error("Target repository must contain wrangler.jsonc or wrangler.toml");
  const wrangler = contents.has("wrangler.jsonc")
    ? parseWranglerJsonc(new TextDecoder().decode(wranglerFile))
    : parseWranglerToml(new TextDecoder().decode(wranglerFile));
  return { sha: branch, contents, wrangler };
}

function md5(bytes) {
  // Cloudflare asset manifests require an MD5 hex digest.
  const words = new Uint32Array(16);
  const bitLength = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  new DataView(padded.buffer).setUint32(padded.length - 8, bitLength, true);
  const k = Array.from({ length: 64 }, (_, i) =>
    Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32)
  );
  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = new DataView(padded.buffer).getUint32(offset + i * 4, true);
    let aa = a, bb = b, cc = c, dd = d;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (bb & cc) | (~bb & dd); g = i; }
      else if (i < 32) { f = (dd & bb) | (~dd & cc); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = bb ^ cc ^ dd; g = (3 * i + 5) % 16; }
      else { f = cc ^ (bb | ~dd); g = (7 * i) % 16; }
      const sum = (aa + f + k[i] + words[g]) >>> 0;
      const shift = shifts[(i % 4) + (i >= 16 ? (i >= 32 ? (i >= 48 ? 12 : 8) : 4) : 0)];
      aa = dd; dd = cc; cc = bb;
      bb = (bb + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0;
  }
  return [a, b, c, d].map((word) => new Uint8Array(new Uint32Array([word]).buffer))
    .map((bytes) => Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join(""))
    .join("");
}

function cloudflareHeaders(token) {
  if (!token) {
    throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  }
  return { Authorization: `Bearer ${token}` };
}

// Secrets Store bindings injected per worker, independent of the repo's
// wrangler.jsonc — bound only when the secret exists in the target
// account's store (an account without it simply doesn't get the binding).
const INJECTED_STORE_SECRETS = {
  "main-client-worker": [
    // Prénom du compte — affiché dans les salutations (site + apps) et
    // éditable depuis la page Compte via /credentials/store/USER_FIRST_NAME.
    { binding: "USER_FIRST_NAME", secret_name: "USER_FIRST_NAME" },
  ],
};

async function injectStoreSecrets(wrangler, target, token, fetchImpl) {
  const extras = INJECTED_STORE_SECRETS[target.worker] || [];
  if (!extras.length) return wrangler;
  const declared = new Set((wrangler.secrets_store_secrets || []).map((b) => b.binding));
  const missing = extras.filter((e) => !declared.has(e.binding));
  if (!missing.length) return wrangler;
  try {
    const headers = cloudflareHeaders(token);
    const storesResponse = await requestJson(
      `${CLOUDFLARE_API}/accounts/${target.accountId}/secrets_store/stores`,
      { headers }, fetchImpl
    );
    const stores = storesResponse.result || [];
    const declaredBindings = wrangler.secrets_store_secrets || [];
    const store = stores.length === 1 ? stores[0]
      : stores.find((item) => declaredBindings.some((b) =>
          b.store_id === item.id || b.store_id === item.name)) || null;
    if (!store?.id) return wrangler;
    const secretsResponse = await requestJson(
      `${CLOUDFLARE_API}/accounts/${target.accountId}/secrets_store/stores/${encodeURIComponent(store.id)}/secrets`,
      { headers }, fetchImpl
    );
    const available = new Set((secretsResponse.result || []).map((s) => s.name));
    const injected = missing
      .filter((e) => available.has(e.secret_name))
      .map((e) => ({ binding: e.binding, store_id: store.id, secret_name: e.secret_name }));
    if (!injected.length) return wrangler;
    return { ...wrangler, secrets_store_secrets: [...declaredBindings, ...injected] };
  } catch {
    // Injection best-effort : un compte sans Secrets Store ou une API en
    // échec ne doit pas bloquer le déploiement du worker.
    return wrangler;
  }
}

async function resolveSecretStoreBindings(wrangler, target, token, fetchImpl) {
  const bindings = wrangler.secrets_store_secrets || [];
  if (!bindings.length) return wrangler;
  const response = await requestJson(
    CLOUDFLARE_API + "/accounts/" + target.accountId + "/secrets_store/stores",
    { headers: cloudflareHeaders(token) },
    fetchImpl
  );
  const stores = response.result || [];
  
  let store = null;
  if (stores.length === 0) {
    throw new Error("No Secrets Store exists in the Cloudflare account");
  } else if (stores.length === 1) {
    store = stores[0];
  } else {
    store = stores.find((item) => bindings.some((binding) =>
      binding.store_id === item.id || binding.store_id === item.name
    ));
  }
  if (!store?.id) throw new Error("Could not resolve the Secrets Store ID");

  const secretsResponse = await requestJson(
    CLOUDFLARE_API + "/accounts/" + target.accountId + "/secrets_store/stores/" + encodeURIComponent(store.id) + "/secrets",
    { headers: cloudflareHeaders(token) },
    fetchImpl
  );
  const availableSecrets = secretsResponse.result || [];
  for (const binding of bindings) {
    if (!availableSecrets.some((secret) => secret.name === binding.secret_name)) {
      throw new Error(
        `Secret Store secret '${binding.secret_name}' was not found for binding '${binding.binding}'`
      );
    }
  }
  
  return {
    ...wrangler,
    secrets_store_secrets: bindings.map((binding) => {
      return { ...binding, store_id: store.id };
    }),
  };
}

export async function resolveD1Bindings(wrangler, target, token, fetchImpl) {
  const bindings = wrangler.d1_databases || [];
  if (!bindings.length) return wrangler;
  const response = await requestJson(
    `${CLOUDFLARE_API}/accounts/${target.accountId}/d1/database`,
    { headers: cloudflareHeaders(token) },
    fetchImpl
  );
  const databases = response.result || [];
  const resolved = [];
  for (const binding of bindings) {
    if (binding.database_id && !binding.database_id.startsWith("__D1_ID_")) {
      // A repository can carry an id from a different installation. Never
      // bind another database or silently replace a missing production DB.
      const local = databases.find(item => binding.database_name
        ? item.name === binding.database_name : item.uuid === binding.database_id);
      if (!local?.uuid) throw new Error("Missing account database for " + binding.binding);
      resolved.push({...binding,database_id:local.uuid});
      continue;
    }
    if (!binding.database_name) {
      throw new Error(`D1 binding '${binding.binding}' needs database_name to resolve its ID`);
    }
    let database = databases.find((item) => item.name === binding.database_name);
    if (!database?.uuid) {
      // Missing database: create it so a brand-new worker can deploy.
      // Tables still have to be created by applying the repo migrations.
      const created = await requestJson(
        `${CLOUDFLARE_API}/accounts/${target.accountId}/d1/database`,
        {
          method: "POST",
          headers: { ...cloudflareHeaders(token), "Content-Type": "application/json" },
          body: JSON.stringify({ name: binding.database_name }),
        },
        fetchImpl
      );
      database = created.result;
      if (!database?.uuid) {
        throw new Error(`D1 database '${binding.database_name}' could not be created`);
      }
    }
    resolved.push({ ...binding, database_id: database.uuid });
  }
  return { ...wrangler, d1_databases: resolved };
}

// Vectorize indexes are account resources. Resolve/create them before upload so
// every per-client luma worker has an isolated index in the same Cloudflare account.
export async function ensureVectorizeIndexes(wrangler, target, token, fetchImpl) {
  const bindings = wrangler.vectorize || [];
  if (!bindings.length) return wrangler;
  const headers = { ...cloudflareHeaders(token), "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/accounts/${target.accountId}/vectorize/v2/indexes`;
  const listed = await requestJson(base, { headers }, fetchImpl);
  const existing = new Map<string, any>((listed.result || []).map((item: any) => [item.name, item]));
  for (const binding of bindings) {
    if (!binding.index_name || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(binding.index_name)) {
      throw new Error(`Vectorize binding '${binding.binding || "?"}' needs a valid index_name`);
    }
    const current = existing.get(binding.index_name);
    if (current) {
      const expected = binding.dimensions || 1024;
      if (current.config?.dimensions && current.config.dimensions !== expected) {
        throw new Error(`Vectorize index '${binding.index_name}' has ${current.config.dimensions} dimensions; expected ${expected}`);
      }
      continue;
    }
    const created = await requestJson(base, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: binding.index_name,
        description: binding.description || `Lumaris ${target.worker} semantic index`,
        config: { dimensions: binding.dimensions || 1024, metric: binding.metric || "cosine" },
      }),
    }, fetchImpl);
    if (!created.result?.name) throw new Error(`Vectorize index '${binding.index_name}' could not be created`);
  }
  return wrangler;
}

// Custom AI Gateways declared by a repo (wrangler.ai_gateways) are verified
// before every deploy; missing ones are created through the Cloudflare API so
// AI traffic never points at a nonexistent gateway.
async function ensureAiGateways(wrangler, target, token, fetchImpl) {
  const gateways = wrangler.ai_gateways;
  if (!Array.isArray(gateways) || !gateways.length) return wrangler;
  const headers = { ...cloudflareHeaders(token), "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/accounts/${target.accountId}/ai-gateway/gateways`;
  // If the token cannot list gateways, still try to create the declared ones —
  // a 403 here means the deploy token lacks AI Gateway permissions entirely.
  let existing = new Set();
  try {
    const list = await requestJson(base, { headers }, fetchImpl);
    existing = new Set((list.result || []).map((gateway) => gateway.id || gateway.name));
  } catch (error) {
    logWarn("update.gateway.list_failed", { worker: target.name, error: errMsg(error) });
  }
  for (const entry of gateways) {
    const id = typeof entry === "string" ? entry : entry?.id;
    if (!id || existing.has(id)) continue;
    try {
      await requestJson(base, {
        method: "POST",
        headers,
        body: JSON.stringify({
        id,
        cache_invalidate_on_update: true,
        cache_ttl: 0,
        collect_logs: true,
        rate_limiting_interval: 0,
        rate_limiting_limit: 0,
        rate_limiting_technique: "fixed",
      }),
      }, fetchImpl);
    } catch (error) {
      // Gateway already exists under a slightly different listing — fine.
      if (/already exist/i.test(error.message)) continue;
      throw error;
    }
    existing.add(id);
  }
  return wrangler;
}

// Queues are account resources referenced by wrangler queues.producers /
// queues.consumers. Create any missing queue before the script upload so
// producer bindings never point at a nonexistent queue (same pattern as
// resolveD1Bindings creating missing databases).
export async function ensureQueues(wrangler, target, token, fetchImpl) {
  const names = new Set<string>();
  for (const producer of wrangler.queues?.producers || []) {
    if (producer?.queue) names.add(String(producer.queue));
  }
  for (const consumer of wrangler.queues?.consumers || []) {
    if (consumer?.queue) names.add(String(consumer.queue));
  }
  if (!names.size) return wrangler;
  const headers = { ...cloudflareHeaders(token), "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/accounts/${target.accountId}/queues`;
  const listed = await requestJson(`${base}?per_page=100`, { headers }, fetchImpl);
  const existing = new Set<string>((listed.result || []).map((queue: any) => queue.queue_name));
  for (const name of names) {
    if (existing.has(name)) continue;
    await requestJson(base, {
      method: "POST",
      headers,
      body: JSON.stringify({ queue_name: name }),
    }, fetchImpl);
    existing.add(name);
  }
  return wrangler;
}

// Registers this worker as consumer of each declared queue. Mirrors wrangler's
// updateQueueConsumers: POST creates the consumer, PUT updates the existing
// one for the same script. Runs after the script upload so script_name is valid.
async function syncQueueConsumers(target, wrangler, token, fetchImpl) {
  const consumers = wrangler.queues?.consumers || [];
  if (!consumers.length) return;
  const headers = { ...cloudflareHeaders(token), "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/accounts/${target.accountId}/queues`;
  for (const consumer of consumers) {
    if (!consumer?.queue) continue;
    const found = await requestJson(`${base}?name=${encodeURIComponent(consumer.queue)}&per_page=10`, { headers }, fetchImpl);
    const queue = (found.result || [])[0];
    if (!queue?.queue_id) throw new Error(`Queue '${consumer.queue}' was not found for ${target.worker}`);
    const body = {
      type: "worker",
      dead_letter_queue: consumer.dead_letter_queue,
      script_name: target.worker,
      settings: {
        batch_size: consumer.max_batch_size,
        max_retries: consumer.max_retries,
        max_wait_time_ms: consumer.max_batch_timeout !== undefined ? consumer.max_batch_timeout * 1000 : undefined,
        max_concurrency: consumer.max_concurrency,
        retry_delay: consumer.retry_delay,
      },
    };
    const detail = await requestJson(`${base}/${queue.queue_id}`, { headers }, fetchImpl);
    const existing = (detail.result?.consumers || []).find(
      (entry: any) => entry?.type === "worker" && (entry?.script === target.worker || entry?.service === target.worker)
    );
    if (existing?.consumer_id) {
      await requestJson(`${base}/${queue.queue_id}/consumers/${existing.consumer_id}`, {
        method: "PUT", headers, body: JSON.stringify(body),
      }, fetchImpl);
    } else {
      await requestJson(`${base}/${queue.queue_id}/consumers`, {
        method: "POST", headers, body: JSON.stringify(body),
      }, fetchImpl);
    }
  }
}

function base64(bytes) {
  let encoded = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    encoded += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(encoded);
}

async function workerExists(target, token, fetchImpl) {
  const response = await fetchImpl(
    `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}`,
    { headers: cloudflareHeaders(token) }
  );
  if (response.ok) return true;
  if (response.status === 404) return false;
  const body = await response.text();
  throw new Error(
    `Cannot inspect Worker ${target.worker} (${response.status}): ${body.slice(0, 300)}`
  );
}

// Keeps the per-script workers.dev route in sync with wrangler.workers_dev.
// Without this, a worker created by a bare PUT upload keeps whatever
// subdomain state Cloudflare defaults to — ed/mega must stay unreachable.
async function syncWorkerSubdomain(target, wrangler, token, fetchImpl, stopped = false) {
  // A stopped account stays closed, except for the worker that can reopen it.
  const enabled = wrangler.workers_dev !== false && (!stopped || target.worker === "admin-client-worker");
  const endpoint = `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}/subdomain`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: { ...cloudflareHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ enabled, previews_enabled: enabled && wrangler.preview_urls === true }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Cannot sync workers.dev subdomain for ${target.worker} (${response.status}): ${body.slice(0, 300)}`);
  }
}

// A script upload does not touch its cron triggers: without this call, a new
// account would never run its scheduled jobs.
export async function syncSchedules(target, wrangler, token, fetchImpl) {
  const crons = wrangler.triggers?.crons;
  if (!Array.isArray(crons)) return;
  await requestJson(`${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}/schedules`, {
    method: "PUT",
    headers: { ...cloudflareHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(crons.map((cron) => ({ cron }))),
  }, fetchImpl);
}

async function enableWorkerSubdomain(target, token, fetchImpl) {
  const endpoint = `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/subdomain`;
  const headers = cloudflareHeaders(token);
  const existing = await fetchImpl(endpoint, { headers });
  let response;
  if (existing.ok) {
    response = await existing.json();
  } else if (existing.status === 404) {
    response = await requestJson(endpoint, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    }, fetchImpl);
  } else {
    const body = await existing.text();
    throw new Error(`Cannot inspect Workers subdomain (${existing.status}): ${body.slice(0, 300)}`);
  }
  const subdomain = response.result?.subdomain || response.result?.name;
  return subdomain ? `${target.worker}.${subdomain}.workers.dev` : null;
}

async function uploadAssets(target, assets, token, fetchImpl) {
  if (!assets.length) return null;
  const manifest = Object.fromEntries(assets.map(({ path, bytes }) => [
    `/${path}`, { hash: md5(bytes), size: bytes.length },
  ]));
  const base = `${CLOUDFLARE_API}/accounts/${target.accountId}/workers/scripts/${encodeURIComponent(target.worker)}`;
  const session = await requestJson(`${base}/assets-upload-session`, {
    method: "POST",
    headers: { ...cloudflareHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ manifest }),
  }, fetchImpl);
  // For a worker that does not exist yet, the session JWT is only an upload
  // token (cfwau_…); the completion JWT is returned by the assets upload call.
  let completionJwt = session.result?.jwt;
  for (const bucket of session.result?.buckets || []) {
    const form = new FormData();
    for (const hash of bucket) {
      const asset = assets.find(({ bytes }) => md5(bytes) === hash);
      if (asset) form.append(hash, base64(asset.bytes));
    }
    const uploaded = await requestJson(`${CLOUDFLARE_API}/accounts/${target.accountId}/workers/assets/upload?base64=true`, {
      method: "POST", headers: cloudflareHeaders(session.result.jwt), body: form,
    }, fetchImpl);
    if (uploaded.result?.jwt) completionJwt = uploaded.result.jwt;
  }
  return completionJwt;
}

/**
 * Deploy a Cloudflare Worker using the Cloudflare API.
 * Uses multipart/form-data with metadata and all module file parts.
 */
async function deployWorkerViaApi(accountId, token, workerName, modules, metadata, fetchImpl) {
  const scriptUrl = `${CLOUDFLARE_API}/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}`;
  
  // Create multipart form data
  const formData = new FormData();
  const moduleName = metadata?.main_module || "src/index.js";
  
  // Add metadata part
  const metadataBlob = new Blob([JSON.stringify({
    ...(metadata || {}),
    "main_module": moduleName,
  })], { type: "application/json" });
  formData.append("metadata", metadataBlob, "metadata");
  
  // Add all module file parts with correct content type
  for (const module of modules) {
    const isJson = module.name.endsWith(".json");
    const moduleBlob = new Blob([module.content], {
      type: isJson ? "application/json" : "application/javascript+module",
    });
    formData.append(module.name, moduleBlob, module.name);
  }
  
  const response = await fetchImpl(scriptUrl, {
    method: "PUT",
    headers: {
      ...cloudflareHeaders(token),
    },
    body: formData,
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Cloudflare API error (${response.status}): ${errorText}`);
  }
  
  const result = await response.json();
  
  return {
    name: workerName,
    status: "updated",
    worker: workerName,
  };
}

export async function updateWorker(
  target: any,
  { token, githubToken, accountId, stopped = false, fetchImpl = fetch }: any = {}
) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  target = { ...target, accountId: target.accountId || accountId };
  if (!target.accountId) throw new Error(`No Cloudflare account ID configured for ${target.name}`);
  const existed = await workerExists(target, token, fetchImpl);
  const previousSettings = existed ? await readLatestVersion(target, token, fetchImpl) : null;
  const repository = await readRepository(target, githubToken, fetchImpl);
  target = {
    ...target,
    mainModule: (repository.wrangler.main || target.mainModule).replace(/\.tsx?$/, ".js"),
    assetsDirectory: (repository.wrangler.assets?.directory || target.assetsDirectory).replace(/^\.\//, ""),
  };
  transpileTypeScript(repository.contents, target.assetsDirectory);
  repository.wrangler = await resolveD1Bindings(repository.wrangler, target, token, fetchImpl);
  repository.wrangler = await ensureVectorizeIndexes(repository.wrangler, target, token, fetchImpl);
  repository.wrangler = await resolveSecretStoreBindings(repository.wrangler, target, token, fetchImpl);
  repository.wrangler = await injectStoreSecrets(repository.wrangler, target, token, fetchImpl);
  repository.wrangler = await ensureAiGateways(repository.wrangler, target, token, fetchImpl);
  repository.wrangler = await ensureQueues(repository.wrangler, target, token, fetchImpl);
  // The issuer alone signs and verifies access tokens. Rotate historical
  // plain-text bindings on migration, then inherit the write-only secret.
  if (target.worker === "authentication-client-worker" &&
      !existingBindings(previousSettings).some(b => b.name === "JWT_SECRET_KEY" && b.type === "secret_text")) {
    repository.wrangler.secret_texts = [
      ...(repository.wrangler.secret_texts || []),
      {name:"JWT_SECRET_KEY",text:crypto.randomUUID()+crypto.randomUUID()}
    ];
  }
  // Custom API provider credentials are encrypted inside settings D1. Create
  // one per-account key once, then inherit the write-only binding later.
  ensureAIProviderEncryptionKey(repository, target, previousSettings);
  ensureAdminSessionKey(repository, target, previousSettings);
  const assets = [...repository.contents.entries()]
    .filter(([path]) => path.startsWith(`${target.assetsDirectory}/`))
    .map(([path, bytes]) => ({ path: path.slice(target.assetsDirectory.length + 1), bytes }));
  const assetToken = await uploadAssets(target, assets, token, fetchImpl);
  
  // Deploy the worker via Cloudflare API (replaces npx wrangler deploy)
  const deployedMigrationTag = Array.isArray(repository.wrangler.migrations) && repository.wrangler.migrations.length
    ? await readMigrationTag(target, token, fetchImpl)
    : undefined;
  const metadata = workerMetadata(target, repository.wrangler, assetToken, previousSettings, deployedMigrationTag);
  
  // Collect all modules needed for deployment
  const modules = [...repository.contents.entries()]
    .filter(([path]) =>
      MODULE_EXTENSIONS.has(path.slice(path.lastIndexOf("."))) &&
      path !== "wrangler.toml" &&
      path !== "wrangler.jsonc" &&
      path !== "package.json" &&
      !path.startsWith(`${target.assetsDirectory}/`)
    )
    .map(([path, bytes]) => ({
      name: path,
      content: new TextDecoder().decode(bytes),
    }));
  
  const deployResult = await deployWorkerViaApi(
    target.accountId,
    token,
    target.worker,
    modules,
    metadata,
    fetchImpl
  );
  await syncWorkerSubdomain(target, repository.wrangler, token, fetchImpl, stopped);
  await syncSchedules(target, repository.wrangler, token, fetchImpl);
  await syncQueueConsumers(target, repository.wrangler, token, fetchImpl);
  return {
    name: target.name,
    status: existed ? "updated" : "created",
    sha: repository.sha,
    worker: target.worker,
    deployResult,
  };}

export async function updateWorkers(
  configuration: any,
  { token, githubToken, accountId, fetchImpl = fetch }: any = {}
) {
  const results = [];
  for (const target of parseConfiguration(configuration)) {
    try {
      results.push(await updateWorker(target, {
        token, githubToken, accountId, fetchImpl,
      }));
    } catch (error) {
      results.push({ name: target.name, status: "error", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}

/**
 * Deploy a single configured worker (matched by its configuration key).
 * Reuses the deployed JWT secret when available so a single deploy does not
 * invalidate existing sessions.
 */
export async function updateSingleWorker(
  configuration: any,
  name: string,
  { token, githubToken, accountId, stopped = false, fetchImpl = fetch }: any = {}
) {
  const target = parseConfiguration(configuration).find((t) => t.name === name);
  if (!target) throw new Error(`Unknown worker '${name}'`);
  return updateWorker(target, { token, githubToken, accountId, stopped, fetchImpl });
}

/**
 * Read-only status report for configured workers: existence on the account,
 * latest deployed version, workers.dev schedules and subdomain state.
 */
export async function auditWorkers(
  configuration: any,
  { token, accountId, name, fetchImpl = fetch }: any = {}
) {
  const targets = parseConfiguration(configuration).filter((t) => !name || t.name === name);
  if (name && !targets.length) throw new Error(`Unknown worker '${name}'`);
  const report = [];
  for (const target of targets) {
    const entry: any = { name: target.name, worker: target.worker, account_id: target.accountId || accountId };
    try {
      const acct = target.accountId || accountId;
      const base = `${CLOUDFLARE_API}/accounts/${acct}/workers/scripts/${encodeURIComponent(target.worker)}`;
      const headers = cloudflareHeaders(token);
      const script = await fetchImpl(base, { headers });
      entry.exists = script.ok;
      if (!script.ok && script.status !== 404) {
        entry.error = `HTTP ${script.status}: ${(await script.text()).slice(0, 200)}`;
      } else if (script.ok) {
        const latest = await readLatestVersion(target, token, fetchImpl);
        if (latest) {
          entry.version_id = latest.id || null;
          entry.version_metadata = latest.metadata || null;
        }
        try {
          const sched = await fetchImpl(`${base}/schedules`, { headers });
          if (sched.ok) {
            const body: any = await sched.json();
            entry.schedules = (body.result?.schedules || body.result || []).map((s: any) => s.cron || s);
          }
        } catch { /* schedules endpoint optional */ }
        try {
          const sub = await fetchImpl(`${base}/subdomain`, { headers });
          if (sub.ok) {
            const body: any = await sub.json();
            entry.workers_dev = body.result?.enabled ?? null;
          }
        } catch { /* subdomain endpoint optional */ }
      }
    } catch (error) {
      entry.error = error instanceof Error ? error.message : String(error);
    }
    report.push(entry);
  }
  return report;
}

/**
 * Ensure every AI Gateway declared in the configured repos' wrangler files
 * (ai_gateways) exists on the account — creates the missing ones.
 * `onlyId` restricts the check to a single gateway id.
 */
export async function ensureDeclaredGateways(
  configuration: any,
  { token, githubToken, accountId, onlyId, fetchImpl = fetch }: any = {}
) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  const headers = { ...cloudflareHeaders(token), "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/accounts/${accountId}/ai-gateway/gateways`;

  // Which gateways does each repo declare?
  const declared = new Map(); // id -> [repo names]
  for (const target of parseConfiguration(configuration)) {
    try {
      const repository = await readRepository(target, githubToken, fetchImpl);
      const list = repository.wrangler.ai_gateways;
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        const id = typeof entry === "string" ? entry : entry?.id;
        if (!id || (onlyId && id !== onlyId)) continue;
        if (!declared.has(id)) declared.set(id, []);
        declared.get(id).push(target.name);
      }
    } catch (error) {
      logWarn("update.gateway.scan_read_failed", { worker: target.name, error: errMsg(error) });
    }
  }
  if (onlyId && !declared.size) throw new Error(`Unknown AI gateway '${onlyId}'`);

  let existing = new Set();
  try {
    const list = await requestJson(base, { headers }, fetchImpl);
    existing = new Set((list.result || []).map((gateway) => gateway.id || gateway.name));
  } catch (error) {
    logWarn("update.gateway.list_failed", { error: errMsg(error) });
  }

  const report = [];
  for (const [id, repos] of declared) {
    const entry: any = { id, declared_by: repos, exists: existing.has(id) };
    if (!entry.exists) {
      try {
        await requestJson(base, { method: "POST", headers, body: JSON.stringify({ id }) }, fetchImpl);
        entry.created = true;
        existing.add(id);
      } catch (error) {
        if (/already exist/i.test(error.message)) { entry.created = false; entry.exists = true; }
        else entry.error = error.message;
      }
    }
    report.push(entry);
  }
  return report;
}

/**
 * Read-only audit of the other Cloudflare resources used on the client
 * account: KV namespaces, R2 buckets, Vectorize indexes, Secrets Store,
 * Workflows, Queues and the workers.dev subdomain.
 * `type` restricts to one resource kind.
 */
export async function auditResources(
  { token, accountId, type, fetchImpl = fetch }: any = {}
) {
  if (!token) throw new Error("CLOUDFLARE_ACCOUNT_TOKEN is not configured");
  const headers = cloudflareHeaders(token);
  const base = `${CLOUDFLARE_API}/accounts/${accountId}`;

  const checks: any = {
    subdomain: async () => {
      try {
        const res = await requestJson(`${base}/workers/subdomain`, { headers }, fetchImpl);
        return res.result || res;
      } catch (e) { return { error: e.message }; }
    },
    kv: () => requestJson(`${base}/storage/kv/namespaces?per_page=100`, { headers }, fetchImpl),
    r2: () => requestJson(`${base}/r2/buckets?per_page=100`, { headers }, fetchImpl),
    vectorize: () => requestJson(`${base}/vectorize/v2/indexes`, { headers }, fetchImpl),
    workflows: () => requestJson(`${base}/workflows?per_page=100`, { headers }, fetchImpl),
    queues: () => requestJson(`${base}/queues?per_page=100`, { headers }, fetchImpl),
    secrets_store: async () => {
      const stores = await requestJson(`${base}/secrets_store/stores`, { headers }, fetchImpl);
      const list = Array.isArray(stores) ? stores : stores?.result || [];
      const detailed = [];
      for (const store of list) {
        try {
          const secrets = await requestJson(
            `${base}/secrets_store/stores/${encodeURIComponent(store.id)}/secrets`, { headers }, fetchImpl);
          detailed.push({ ...store, secrets: (secrets?.result || secrets || []).map((s: any) => s.name) });
        } catch { detailed.push({ ...store, secrets: null }); }
      }
      return detailed;
    },
    ai_gateways: () => requestJson(`${base}/ai-gateway/gateways`, { headers }, fetchImpl),
  };

  const wanted = type ? [type] : Object.keys(checks);
  const report: any = {};
  for (const kind of wanted) {
    const fn = checks[kind];
    if (!fn) { report[kind] = { error: `unknown resource type '${kind}'` }; continue; }
    try { report[kind] = await fn(); }
    catch (error) { report[kind] = { error: error instanceof Error ? error.message : String(error) }; }
  }
  return report;
}
