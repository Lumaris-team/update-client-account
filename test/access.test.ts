import test from "node:test";
import assert from "node:assert/strict";
import updater from "../src/index.ts";
import {workerMetadata} from "../src/worker-updater.ts";

test("every public updater route stays closed, even with an old bearer token", async()=>{
  const env = {UPDATER_TOKEN:"legacy-fixture".repeat(4), CONFIGURATION:"{}"};
  for(const path of ["/all","/workers","/storage","/gateway","/subjects","/resources","/database","/api/database","/api/update-workers","/api/internal/all"]) {
    for (const headers of [{}, {Authorization:"Bearer "+env.UPDATER_TOKEN}]) {
      const req = new Request("https://account.test"+path,{method:"POST",headers});
      const res = await updater.fetch(req,env,{});
      assert.equal(res.status,404,`${path} must not be public`);
      assert.equal(res.headers.has("access-control-allow-origin"),false);
    }
  }
});

test("the internal deployment trigger awaits its report instead of running past waitUntil", async () => {
  let waitUntilCalls = 0;
  let legs = 0;
  const env = {
    CONFIGURATION: "{}",
    CLOUDFLARE_ACCOUNT_TOKEN: "fixture-token",
    CLOUDFLARE_ACCOUNT_ID: "fixture-account",
    SELF: {
      async fetch() {
        legs++;
        await new Promise((resolve) => setTimeout(resolve, 40));
        return Response.json({ errors: [], databases: [] });
      },
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/d1/database?name=settings")) {
      return Response.json({ success: true, result: [{ name: "settings", uuid: "settings-db" }] });
    }
    if (url.includes("/d1/database/settings-db/query")) {
      const { sql } = JSON.parse(String(init?.body));
      return Response.json({ success: true, result: [{ results: sql.startsWith("SELECT") ? [] : [] }] });
    }
    return originalFetch(input, init);
  };
  let response: Response;
  try {
    response = await updater.fetch(
      new Request("https://update-client-account/api/internal/all", { method: "POST" }),
      env,
      { waitUntil() { waitUntilCalls++; } },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  const body: any = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.completed, true);
  assert.equal(legs, 3);
  assert.equal(waitUntilCalls, 0);
});

test("the queue retries instead of deploying when emergency-stop state is unavailable", async () => {
  let retries = 0;
  let acknowledgements = 0;
  let fanoutCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json(
    { success: false, errors: [{ message: "unavailable" }] },
    { status: 503 },
  );
  try {
    await updater.queue({ messages: [{
      body: { job: "all" },
      ack() { acknowledgements++; },
      retry() { retries++; },
    }] }, {
      CLOUDFLARE_ACCOUNT_TOKEN: "fixture-token",
      CLOUDFLARE_ACCOUNT_ID: "fixture-account",
      SELF: { async fetch() { fanoutCalls++; return Response.json({}); } },
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(retries, 1);
  assert.equal(acknowledgements, 0);
  assert.equal(fanoutCalls, 0);
});

test("only the authentication worker inherits an existing private signing key",()=>{
  const check=(worker,type)=>workerMetadata({worker,mainModule:'index.js'}, {},null,{bindings:[{name:'JWT_SECRET_KEY',type}]}).bindings;
  assert.deepEqual(check("main-client-worker","plain_text"),[]);
  assert.deepEqual(check("main-client-worker","secret_text"),[]);
  assert.deepEqual(check("authentication-client-worker","secret_text"),[{type:"inherit",name:"JWT_SECRET_KEY"}]);
});

test('AI deployments drop legacy administrator credentials and retain a dedicated AI secret',()=>{
  const metadata=workerMetadata({worker:'ai-client-worker',mainModule:'index.js'},
    {secret_texts:[{name:'CLOUDFLARE_API_TOKEN',text:'__UPDATER_TOKEN__'}]},null,
    {bindings:[{name:'CLOUDFLARE_API_TOKEN',type:'secret_text'},
      {name:'AI_CF_API_TOKEN',type:'secret_text'},{name:'JWT_SECRET_KEY',type:'secret_text'}]});
  assert.deepEqual(metadata.bindings,[{name:'AI_CF_API_TOKEN',type:'inherit'}]);
});

test('the target instance supplies both its AI account and its database ids',async()=>{
  const {resolveD1Bindings}=await import('../src/worker-updater.ts');
  const target={accountId:'instance',worker:'ai-client-worker',mainModule:'index.js'};
  const config={vars:{CLOUDFLARE_ACCOUNT_ID:'example'},d1_databases:[
    {binding:'DB',database_name:'school_data',database_id:'example-id'}]};
  const fetchImpl=async url=>{
    assert.match(url,/accounts\/instance\/d1\/database/);
    return Response.json({success:true,result:[{name:'school_data',uuid:'local-id'}]});
  };
  const local=await resolveD1Bindings(config,target,'test',fetchImpl);
  assert.deepEqual(workerMetadata(target,local).bindings,[
    {name:'CLOUDFLARE_ACCOUNT_ID',type:'plain_text',text:'instance'},
    {name:'DB',type:'d1',id:'local-id'}]);
  await assert.rejects(resolveD1Bindings(config,target,'test',async()=>Response.json({result:[]})),/Missing account database/);
});

test('password changes use the instance store and stop on ambiguity',async()=>{
  const {setStoreSecret}=await import('../src/credentials.ts');
  const request = {accountId:'local',name:'MAIN_PASSWORD',token:'test',value:'fixture'};
  const calls=[];
  await setStoreSecret({...request,fetchImpl:async(url,options)=>{
    calls.push([options.method || 'GET',url]);
    return Response.json({result:url.endsWith('/stores')?[{id:'my-store'}]:[{id:'entry',name:'MAIN_PASSWORD'}]});
  }});
  assert.equal(calls[2][0],'PATCH');
  assert.match(calls[2][1],/accounts\/local\/secrets_store\/stores\/my-store\/secrets\/entry$/);
  await assert.rejects(setStoreSecret({...request,fetchImpl:async()=>Response.json({result:[{id:'a'},{id:'b'}]})}),/ambiguous/);
});
