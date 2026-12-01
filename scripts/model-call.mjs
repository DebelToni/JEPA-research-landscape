/** Tool-free, connection-bound Codex Responses client. Only the installed Pi Next
 * proxy provider is registered; JEPA never loads the upstream OAuth store. */
import {readFile, realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const PROVIDER = 'codex-proxy';

export function proxyOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw new Error('Expected a loopback HTTP proxy origin');
  return url.origin;
}

export async function complete(runtime, model, input, selection, origin) {
  const endpoint = proxyOrigin(origin) + '/backend-api/codex/responses';
  if (model.provider !== PROVIDER || model.baseUrl !== origin + '/backend-api' || model.api !== 'openai-codex-responses')
    throw new Error('Expected proxy model');
  if (typeof input.system !== 'string' || typeof input.prompt !== 'string') throw new Error('Invalid prompt');
  const timeout = input.timeout_ms ?? 180000;
  const maxTokens = input.max_tokens ?? 12000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 3600000 ||
      !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 32000) throw new Error('Invalid call bounds');
  const started = new Date().toISOString();
  let route = null, returnedModel = null;
  const result = await runtime.completeSimple(model, {
    systemPrompt: input.system,
    messages: [{role: 'user', content: input.prompt, timestamp: Date.now()}], tools: []
  }, {toolChoice: 'none', transport: 'sse', maxRetries: 0, maxTokens,
    reasoning: selection.thinking, serviceTier: selection.serviceTier, signal: AbortSignal.timeout(timeout),
    headers: {'X-Pi-Request-Class': 'immediate'},
    fetch: (url, init) => {
      if (String(url) !== endpoint || init.method !== 'POST') throw new Error('Unexpected model destination');
      return fetch(url, {...init, redirect: 'error'});
    },
    onProviderStreamEvent: event => {
      if (event.type === 'pi.proxy.route') {
        const {requestId, accountLabel, upstreamProvider, wireModel, fallback, attempt} = event;
        route = {requestId, accountLabel, upstreamProvider, wireModel, fallback, attempt};
      }
      if (event.type === 'response.completed' && route && typeof event.response?.model === 'string')
        returnedModel = event.response.model;
      if (event.type === 'pi.proxy.completion' && route && route.requestId === event.requestId)
        returnedModel = event.returnedModel ?? returnedModel;
    }});
  const metadata = {usage: result.usage ?? null, stopReason: result.stopReason, model: model.id, provider: PROVIDER,
    thinking: selection.thinking, serviceTier: selection.serviceTier ?? null, transport: 'sse', route, returnedModel,
    diagnostic: result.stopReason === 'error' ? 'proxy_response_error' : null, started_at: started, ended_at: new Date().toISOString()};
  if (result.content.some(p => p.type === 'toolCall')) return {...metadata, text: '', rejected: 'tool_call'};
  return {...metadata, text: result.content.filter(p => p.type === 'text').map(p => p.text).join('')};
}

export async function main(input, env = process.env) {
  for (const key of ['JEPA_PROFILE_PATH', 'JEPA_PROVIDER', 'JEPA_PI_RELEASE', 'JEPA_PROXY_URL', 'JEPA_PROXY_TOKEN_FILE'])
    if (!env[key]) throw new Error(`Missing configuration: ${key}`);
  if (env.JEPA_PROVIDER !== PROVIDER || (env.JEPA_TRANSPORT ?? 'sse') !== 'sse') throw new Error('Only codex-proxy over SSE is supported');
  const origin = proxyOrigin(env.JEPA_PROXY_URL);
  const selection = JSON.parse(await readFile(env.JEPA_PROFILE_PATH, 'utf8'));
  if (!selection.model || !selection.thinking) throw new Error('Resolved profile required');
  const root = await realpath(env.JEPA_PI_RELEASE);
  const load = name => import(pathToFileURL(join(root, name)).href);
  const {createModels, clampThinkingLevel} = await load('vendor/ultra/node_modules/@earendil-works/pi-ai/dist/models.js');
  const {createProxyProvider} = await load('distro/runtime/provider.mjs');
  const runtime = createModels();
  runtime.setProvider(createProxyProvider({baseUrl: origin, tokenFile: env.JEPA_PROXY_TOKEN_FILE}));
  const model = runtime.getModel(PROVIDER, selection.model);
  if (!model || clampThinkingLevel(model, selection.thinking) !== selection.thinking)
    throw new Error('Proxy model or reasoning level unavailable');
  return complete(runtime, model, input, selection, origin);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let raw = '';
    for await (const part of process.stdin) {raw += part; if (raw.length > 2000000) throw new Error('Input too large');}
    process.stdout.write(JSON.stringify(await main(JSON.parse(raw))));
  } catch {console.error('Pi Proxy model call failed; no JEPA retry or fallback.'); process.exitCode = 1;}
}
