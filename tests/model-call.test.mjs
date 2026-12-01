import test from 'node:test';
import assert from 'node:assert/strict';
import {complete, proxyOrigin, main} from '../scripts/model-call.mjs';

const origin = 'http://127.0.0.1:1234';
const model = {id: 'test', provider: 'codex-proxy', api: 'openai-codex-responses', baseUrl: origin+'/backend-api'};
const input = {system:'safe', prompt:'untrusted', timeout_ms:1000, max_tokens:512};
const profile = {thinking:'low', serviceTier:'priority'};

test('immediate proxy call preserves bounds, selection, usage and route receipt', async () => {
  const runtime = {async completeSimple(m, context, options) {
    assert.equal(m, model); assert.deepEqual(context.tools, []);
    assert.equal(options.toolChoice, 'none'); assert.equal(options.maxRetries, 0);
    assert.equal(options.transport, 'sse'); assert.equal(options.reasoning, 'low');
    assert.equal(options.maxTokens,512); assert.equal(options.serviceTier,'priority');
    assert.equal(options.headers['X-Pi-Request-Class'], 'immediate');
    assert.ok(options.signal instanceof AbortSignal);
    assert.throws(()=>options.fetch('https://example.org/', {method:'POST'}), /destination/);
    options.onProviderStreamEvent({type:'pi.proxy.route', requestId:'r', wireModel:'test', accountLabel:'fixture', fallback:false, attempt:1});
    options.onProviderStreamEvent({type:'pi.proxy.completion',requestId:'another',returnedModel:'wrong'});
    return {content: [{type: 'text', text: '{}'}], stopReason: 'stop', usage: {input: 12, output: 2}};
  }};
  const result = await complete(runtime, model, input, profile, origin);
  assert.equal(result.text,'{}'); assert.equal(result.provider,'codex-proxy');
  assert.equal(result.usage.input,12); assert.equal(result.route.requestId,'r'); assert.equal(result.returnedModel,null);
});

test('reject tool output and do not retry failed requests', async () => {
  const tool = {completeSimple: async()=>({content:[{type:'toolCall'}],stopReason:'toolUse',usage:{output:10}})};
  const result = await complete(tool,model,input,profile,origin);
  assert.equal(result.rejected,'tool_call'); assert.equal(result.text,''); assert.equal(result.stopReason,'toolUse');
  let count=0;
  await assert.rejects(complete({completeSimple:async()=>{count++;throw Error('offline');}},model,input,profile,origin), /offline/);
  assert.equal(count,1);
});

test('no direct provider, remote origin, or implicit fallback', async () => {
  for(const url of ['https://example.org','http://user@127.0.0.1','http://127.0.0.1/other']) assert.throws(()=>proxyOrigin(url));
  await assert.rejects(main({},{}), /Missing configuration/);
  await assert.rejects(complete({}, {...model,provider:'openai-codex'},input,profile,origin), /proxy model/);
  await assert.rejects(complete({}, model, {...input,timeout_ms:0},profile,origin), /Invalid call bounds/);
});
