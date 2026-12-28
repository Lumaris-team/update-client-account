import test from "node:test";
import assert from "node:assert/strict";
import { credentialsStatus, setCredential, deleteCredential } from "../src/credentials.ts";

test("provider secrets stay write-only and scoped to the AI worker", async () => {
  const values = new Map();
  const worker = "ai-client-worker";
  const config = {
    worker, accountId:"test", token:"example",
    fetchImpl:async (url, init) => {
      if (!url.includes("/ai-client-worker/")) return Response.json({success:true,result:[]});
      if (init.method === "PUT") {
        const {name, text, type} = JSON.parse(init.body);
        assert.equal(type,"secret_text");
        values.set(name,text);
      } else if (init.method === "DELETE") values.delete(url.split("/").pop());
      return Response.json({success:true,result:Array.from(values, ([name,text])=>({name,text}))});
    }
  };
  for (const name of ["OPENAI_API_TOKEN","OPENROUTER_API_TOKEN","ANTHROPIC_API_TOKEN"]) {
    const input = {...config, name, value:"placeholder-private"};
    await assert.rejects(setCredential({...input,worker:"mega-client-worker"}));
    assert.deepEqual(await setCredential(input),{worker,name,set:true});
    const status = await credentialsStatus(config);
    assert.deepEqual(status.credentials[worker][name],{set:true});
    assert.ok(!JSON.stringify(status).includes(input.value));
    await deleteCredential(input);
    assert.deepEqual((await credentialsStatus(config)).credentials[worker][name],{set:false});
  }
});

test("the updater can no longer store or report ÉcoleDirecte login secrets", async () => {
  const config = { accountId:"test", token:"example", fetchImpl:async () => Response.json({success:true,result:[]}) };
  await assert.rejects(setCredential({...config,worker:"ed-client-worker",name:"ED_USERNAME",value:"private"}));
  const status = await credentialsStatus(config);
  assert.equal(status.credentials["ed-client-worker"],undefined);
});
