/* Brain: the Codex CLI you already signed in to (ChatGPT plan, no API key).
   Talks JSON-RPC to `codex app-server`, one long-lived process, so words stream in as they are written.
   The character only chats: shell, apps, plugins, MCP servers and image tools are switched off, the sandbox is read-only and nothing is saved. */
import {spawn, spawnSync} from 'node:child_process'; import {mkdtempSync} from 'node:fs'; import {tmpdir} from 'node:os'; import path from 'node:path';
const OFF = ['plugins', 'apps', 'shell_tool', 'unified_exec', 'browser_use', 'browser_use_external', 'computer_use', 'image_generation', 'multi_agent', 'hooks', 'goals', 'tool_suggest', 'skill_mcp_dependency_install'];
let ps, seq = 0, ready, mcp = {}; const wait = new Map, turns = new Map, threads = new Map;
export const hasCodex = () => { try { return spawnSync('codex', ['--version'], {timeout: 5000}).status === 0 } catch { return false } };
const send = m => ps.stdin.write(JSON.stringify(m) + '\n');
const call = (method, params) => new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); send({id, method, params}) });
function boot() {
  if (ready) return ready;
  const known = new Set((spawnSync('codex', ['features', 'list'], {encoding: 'utf8', timeout: 8000}).stdout || '').split('\n').map(l => l.split(/\s+/)[0]));
  ps = spawn('codex', ['app-server', ...OFF.filter(f => known.has(f)).flatMap(f => ['--disable', f])], {stdio: ['pipe', 'pipe', 'ignore'], cwd: mkdtempSync(path.join(tmpdir(), 'stellae-'))});
  ps.on('exit', () => { ready = null; threads.clear(); for (const t of turns.values()) t.no(new Error('Codex stopped')); turns.clear() }); ps.on('error', () => { ready = null });
  let b = ''; ps.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); if (l.trim()) try { on(JSON.parse(l)) } catch { } } });
  return ready = (async () => {
    await call('initialize', {clientInfo: {name: 'stellae-live', title: 'Stellae Live', version: '1.0.0'}, capabilities: null}); send({method: 'initialized'});
    try { const c = await call('config/read', {}); for (const k in c.config?.mcp_servers || {}) mcp[k] = {enabled: false} } catch { }
  })();
}
function on(m) {
  if (m.id !== undefined && !m.method) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w[1](new Error(m.error.message)) : w[0](m.result); return }
  if (m.id !== undefined) return send({id: m.id, error: {code: -32601, message: 'not available'}});   // never approve anything
  const t = turns.get(m.params?.threadId); if (!t) return;
  if (m.method === 'item/agentMessage/delta') t.on(m.params.delta);
  else if (m.method === 'turn/completed') { turns.delete(m.params.threadId); const e = m.params.turn.error; e ? t.no(new Error(e.message)) : t.ok() }
}
const start = (system, model) => call('thread/start', {model: model || null, cwd: null, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, baseInstructions: system, config: {mcp_servers: mcp, web_search: 'disabled', project_doc_max_bytes: 0}});
/* get ready before the first word is typed: starts the process and prepares one conversation */
export async function warmCodex({system, model}) { await boot(); if (threads.get('warm')?.system !== system) threads.set('warm', {...await start(system, model), system}) }
/* session: any string from the page. The same session keeps its thread, so only the new line is sent. */
export async function chatCodex({session, system, messages, model, effort = 'low', signal}, onText) {
  await boot(); const key = session + '\n' + system; let th = threads.get(key), text = messages.at(-1).content;
  if (!th) {
    const spare = threads.get('warm'); threads.delete('warm'); const r = spare?.system === system ? spare : await start(system, model);
    th = {id: r.thread.id, model: r.model}; threads.set(key, th); if (messages.length > 1) text = 'Conversation so far:\n' + messages.slice(0, -1).map(m => (m.role === 'user' ? 'Visitor: ' : 'You: ') + m.content).join('\n') + '\n\nVisitor: ' + text;
  }
  const done = new Promise((ok, no) => turns.set(th.id, {on: onText, ok, no})); const {turn} = await call('turn/start', {threadId: th.id, input: [{type: 'text', text, text_elements: []}], effort, summary: 'none'});
  signal?.addEventListener('abort', () => call('turn/interrupt', {threadId: th.id, turnId: turn.id}).catch(() => { })); await done; return th.model;
}
export const stopCodex = () => ps?.kill();
