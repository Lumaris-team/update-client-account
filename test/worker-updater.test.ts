import test from "node:test";
import assert from "node:assert/strict";
import {
  parseConfiguration,
  parseRepositoryUrl,
  parseWranglerToml,
  existingJwtSecret,
  workerMetadata,
} from "../src/worker-updater.ts";

test("parses HTTPS and SSH GitHub repository URLs", () => {
  assert.deepEqual(parseRepositoryUrl("https://github.com/acme/worker.git"), {
    owner: "acme",
    repo: "worker",
  });
  assert.deepEqual(parseRepositoryUrl("git@github.com:acme/worker"), {
    owner: "acme",
    repo: "worker",
  });
});

test("parses the documented configuration shape", () => {
  assert.deepEqual(parseConfiguration('{"worker1":"https://github.com/acme/one"}'), [
    {
      name: "worker1",
      owner: "acme",
      repo: "one",
      branch: undefined,
      worker: "worker1",
      accountId: undefined,
      assetsDirectory: "src/frontend",
      mainModule: "src/index.js",
    },
  ]);
});

test("parses configuration wrapped as a JSON string", () => {
  const configuration = JSON.stringify(JSON.stringify({
    worker1: "https://github.com/acme/one",
  }));
  assert.equal(parseConfiguration(configuration)[0].repo, "one");
});

test("parses configuration including TOML single-quote delimiters", () => {
  assert.equal(
    parseConfiguration('\'{"worker1":"https://github.com/acme/one"}\'')[0].repo,
    "one"
  );
});

test("parses a complete deployment target", () => {
  assert.deepEqual(parseConfiguration(JSON.stringify({
    dashboard: {
      repository: "https://github.com/acme/dashboard",
      worker: "dashboard-prod",
      accountId: "account",
      branch: "production",
      assetsDirectory: "public",
      mainModule: "src/worker.js",
    },
  })), [{
    name: "dashboard",
    owner: "acme",
    repo: "dashboard",
    worker: "dashboard-prod",
    accountId: "account",
    branch: "production",
    assetsDirectory: "public",
    mainModule: "src/worker.js",
  }]);
});

test("parses Wrangler bindings", () => {
  const config = parseWranglerToml(`
    main = "src/index.js"
    compatibility_date = "2026-07-19"
    [vars]
    MODE = "production"
    [assets]
    directory = "./src/frontend"
    [[kv_namespaces]]
    binding = "CACHE"
    id = "kv-id"
    [[d1_databases]]
    binding = "DB"
    database_id = "d1-id"
    [[workflows]]
    name = "grades"
    binding = "GRADES"
  `);
  assert.equal(config.main, "src/index.js");
  assert.equal(config.vars.MODE, "production");
  assert.equal(config.assets.directory, "./src/frontend");
  assert.deepEqual(config.kv_namespaces[0], { binding: "CACHE", id: "kv-id" });
  assert.deepEqual(config.d1_databases[0], { binding: "DB", database_id: "d1-id" });
  assert.deepEqual(config.workflows[0], { name: "grades", binding: "GRADES" });
});

test("includes Wrangler observability settings in deployment metadata", () => {
  const observability = {
    enabled: true,
    head_sampling_rate: 1,
    logs: { enabled: true, invocation_logs: true },
  };
  assert.deepEqual(
    workerMetadata(
      { mainModule: "src/index.js" },
      { observability },
      undefined
    ).observability,
    observability
  );
});

test("reuses the existing JWT signing secret from deployed worker settings", () => {
  assert.equal(existingJwtSecret({
    metadata: {
      bindings: [{
        name: "JWT_SECRET_KEY",
        type: "plain_text",
        text: "existing-test-secret",
      }],
    },
  }), "existing-test-secret");
  assert.equal(existingJwtSecret({ bindings: [] }), null);
});

test("serializes Secrets Store references as secrets_store_secret bindings", () => {
  const metadata = workerMetadata(
    { mainModule: "src/index.js" },
    {
      secrets_store_secrets: [{
        binding: "MAIN_PASSWORD",
        store_id: "store-id",
        secret_name: "MAIN_PASSWORD",
      }],
    },
    undefined
  );
  assert.deepEqual(metadata.bindings, [{
    name: "MAIN_PASSWORD",
    type: "secrets_store_secret",
    store_id: "store-id",
    secret_name: "MAIN_PASSWORD",
  }]);
});

test("does not deploy empty secret text placeholders", () => {
  const metadata = workerMetadata(
    { mainModule: "src/index.js" },
    {
      secret_texts: [
        { name: "MAIN_USERNAME", text: "" },
        { name: "MAIN_PASSWORD", text: "" },
      ],
    },
    undefined
  );
  assert.deepEqual(metadata.bindings, []);
});

test("inherits existing bindings during a replacement upload", () => {
  const metadata = workerMetadata(
    { mainModule: "src/index.js" },
    { vars: { MODE: "production" } },
    undefined,
    {
      result: {
        bindings: [
          { name: "MAIN_USERNAME", type: "secrets_store_secret" },
          { name: "MAIN_PASSWORD", type: "secrets_store_secret" },
        ],
      },
    }
  );
  assert.deepEqual(metadata.bindings, [
    { name: "MODE", type: "plain_text", text: "production" },
    { name: "MAIN_USERNAME", type: "inherit" },
    { name: "MAIN_PASSWORD", type: "inherit" },
  ]);
});

test("keeps the LumaQuiz secret but drops the obsolete plain variable", () => {
  const name = "LUMAQUIZ_DIRECTORY_KEY";
  const bindings = (type: string) => workerMetadata(
    { mainModule: "src/index.js" }, {}, undefined,
    { result: { bindings: [{ name, type }] } }
  ).bindings;
  assert.deepEqual(bindings("plain_text"), []);
  assert.deepEqual(bindings("secret_text"), [{ name, type: "inherit" }]);
});

test("serializes Durable Object migrations in the upload API shape", () => {
  const wrangler = {
    migrations: [
      { tag: "v1", new_sqlite_classes: ["Room"] },
      { tag: "v2", renamed_classes: [{ from: "Old", to: "Room" }] },
    ],
  };
  // New worker: all steps, no old_tag.
  assert.deepEqual(
    workerMetadata({ mainModule: "src/index.js" }, wrangler, undefined, undefined, null).migrations,
    {
      new_tag: "v2",
      steps: [
        { new_sqlite_classes: ["Room"] },
        { renamed_classes: [{ from: "Old", to: "Room" }] },
      ],
    }
  );
  // Deployed at v1: only the pending v2 step, with old_tag.
  assert.deepEqual(
    workerMetadata({ mainModule: "src/index.js" }, wrangler, undefined, undefined, "v1").migrations,
    {
      old_tag: "v1",
      new_tag: "v2",
      steps: [{ renamed_classes: [{ from: "Old", to: "Room" }] }],
    }
  );
  // Already at the latest tag: nothing to send.
  assert.equal(
    workerMetadata({ mainModule: "src/index.js" }, wrangler, undefined, undefined, "v2").migrations,
    undefined
  );
});

test("rejects malformed configuration and non-GitHub URLs", () => {
  assert.throws(() => parseConfiguration("[]"), /JSON object/);
  assert.throws(() => parseRepositoryUrl("https://gitlab.com/acme/worker"), /Unsupported/);
});
