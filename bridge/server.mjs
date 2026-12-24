#!/usr/bin/env node
/* Stellae Live · bridge. Serves the page and connects it to a language model and a voice.
   It listens on this computer only. Keys stay in this process and are never sent to the page.
     node bridge/server.mjs            then open http://localhost:8790
   Brains (first one found is used, or pick one in the page):
     Claude    npm i @anthropic-ai/sdk, then `ant auth login` or ANTHROPIC_API_KEY
     Codex     the Codex CLI, already signed in. No key needed
     Any       LLM_BASE_URL + LLM_MODEL (+ LLM_API_KEY): anything that speaks the chat-completions format
     Ollama    running on this computer
   Voices:     DOUBAO_TTS_KEY · TTS_BASE_URL (+ TTS_API_KEY, TTS_MODEL) · macOS `say` · otherwise the browser's own voice */
import http from 'node:http'; import {readFile, mkdtemp, rm, access} from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'; import {spawn} from 'node:child_process';
import {hasCodex, chatCodex, warmCodex, stopCodex} from './codex.mjs';
const env = process.env, PORT = +env.PORT || 8790, ROOT = path.resolve(import.meta.dirname, '..'), OPEN = ['index.html', 'src', 'characters', 'assets', 'tests', 'docs'];
const MIME = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', md: 'text/markdown; charset=utf-8', mp3: 'audio/mpeg', wav: 'audio/wav'};
const there = p => access(p).then(() => true, () => false);

/* ---------- brains ---------- */
let claude;
const BRAINS = {
  claude: {name: 'Claude', model: env.STELLAE_CLAUDE_MODEL || 'claude-opus-5-6',
    async ready() { try { await import('@anthropic-ai/sdk') } catch { return false } return !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE || await there(path.join(os.homedir(), '.config/anthropic/credentials'))) },
    async chat({system, messages, signal}, onText) {
      const {default: Anthropic} = await import('@anthropic-ai/sdk'); claude ??= new Anthropic();
      const s = claude.beta.messages.stream({model: this.model, max_tokens: 4000, system, messages, output_config: {effort: env.STELLAE_EFFORT || 'low'}, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'}, {signal});
      s.on('text', onText); const m = await s.finalMessage(); if (m.stop_reason === 'refusal') throw new Error('The model declined to answer that one.'); return m.model;
    }},
  codex: {name: 'Codex', model: env.CODEX_MODEL || '', ready: async () => hasCodex(), warm(q) { return warmCodex({...q, model: this.model}) }, chat(q, onText) { return chatCodex({...q, model: this.model, effort: env.STELLAE_EFFORT || 'low'}, onText) }},
  custom: {name: env.LLM_NAME || 'Custom', model: env.LLM_MODEL || '', ready: async () => !!(env.LLM_BASE_URL && env.LLM_MODEL), chat(q, onText) { return completions(env.LLM_BASE_URL, env.LLM_API_KEY, this.model, q, onText) }},
  ollama: {name: 'Ollama', model: env.OLLAMA_MODEL || '',
    async ready() { try { const r = await fetch('http://127.0.0.1:11434/api/tags', {signal: AbortSignal.timeout(600)}); const m = (await r.json()).models || []; this.model ||= m[0]?.name || ''; return !!this.model } catch { return false } },
    chat(q, onText) { return completions('http://127.0.0.1:11434/v1', '', this.model, q, onText) }},
};
async function completions(base, key, model, {system, messages, signal}, onText) {
  const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', {method: 'POST', signal, headers: {'content-type': 'application/json', ...(key && {authorization: 'Bearer ' + key})}, body: JSON.stringify({model, stream: true, messages: [{role: 'system', content: system}, ...messages]})});
  if (!r.ok) throw new Error(`The model server answered ${r.status}`); const d = new TextDecoder; let b = '';
  for await (const c of r.body) { b += d.decode(c, {stream: true}); let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (l.startsWith('data:') && l !== 'data: [DONE]') try { const t = JSON.parse(l.slice(5)).choices?.[0]?.delta?.content; if (t) onText(t) } catch { } } }
  return model;
}

/* ---------- voices ---------- */
const MOOD = {smile: '带着微笑', happy: '开心，笑着说', surprised: '惊喜', shy: '害羞，小声一点', tender: '温柔，轻轻地安慰', pout: '有点不满，撒娇', sad: '难过，低落', proud: '得意', thinking: '一边想一边说', listening: '关心地问'};
const VOICES = {
  doubao: {ready: () => !!env.DOUBAO_TTS_KEY, async say({text, voice = {}, lang, mood}) {
    const speaker = voice.doubao?.[lang] || (typeof voice.doubao === 'string' && voice.doubao) || 'zh_female_xiaohe_uranus_bigtts', r = await fetch('https://openspeech.bytedance.com/api/v3/tts/unidirectional', {method: 'POST', headers: {'content-type': 'application/json', 'x-api-key': env.DOUBAO_TTS_KEY, 'x-api-resource-id': env.DOUBAO_TTS_RESOURCE || 'seed-tts-2.0', 'x-api-request-id': crypto.randomUUID()}, body: JSON.stringify({user: {uid: 'stellae-live'}, req_params: {text, speaker, audio_params: {format: 'mp3', sample_rate: 24000, speech_rate: voice.speed || 0}, additions: JSON.stringify({explicit_language: lang === 'zh' ? 'zh' : 'en', context_texts: [[voice.manner, MOOD[mood]].filter(Boolean).join('，') || '自然地聊天']})}})});
    if (!r.ok) throw new Error('voice service answered ' + r.status); const out = []; let code;
    for (const l of (await r.text()).split('\n')) if (l.trim()) { const j = JSON.parse(l); if (j.data) out.push(Buffer.from(j.data, 'base64')); if (j.code && j.code !== 20000000) code = j.code + ' ' + j.message } if (!out.length) throw new Error('no audio ' + (code || '')); return ['audio/mpeg', Buffer.concat(out)] }},
  custom: {ready: () => !!env.TTS_BASE_URL, async say({text, voice = {}}) { const r = await fetch(env.TTS_BASE_URL.replace(/\/$/, '') + '/audio/speech', {method: 'POST', headers: {'content-type': 'application/json', ...(env.TTS_API_KEY && {authorization: 'Bearer ' + env.TTS_API_KEY})}, body: JSON.stringify({model: env.TTS_MODEL || 'tts-1', voice: voice.custom || env.TTS_VOICE || 'alloy', input: text, response_format: 'mp3'})}); if (!r.ok) throw new Error('voice service answered ' + r.status); return ['audio/mpeg', Buffer.from(await r.arrayBuffer())] }},
  say: {ready: () => process.platform === 'darwin', async say({text, voice = {}, lang}) {
    const d = await mkdtemp(path.join(os.tmpdir(), 'stellae-say-')), f = path.join(d, 'a.wav');
    try { await new Promise((ok, no) => { const p = spawn('say', ['-v', voice.say?.[lang] || (lang === 'zh' ? 'Tingting' : 'Samantha'), '-o', f, '--data-format=LEI16@24000', '-f', '-'], {stdio: ['pipe', 'ignore', 'ignore']}); p.on('error', no); p.on('close', c => c ? no(new Error('say failed')) : ok()); p.stdin.end(text) }); return ['audio/wav', await readFile(f)] } finally { await rm(d, {recursive: true, force: true}) } }},
};

/* ---------- http ---------- */
let known; const status = () => known ??= (async () => {
  const brains = []; for (const [id, b] of Object.entries(BRAINS)) if (await b.ready()) brains.push({id, name: b.name, model: b.model});
  const want = brains.find(b => b.id === env.BRAIN); return {brains, brain: (want || brains[0])?.id || null, voice: Object.keys(VOICES).find(k => env.VOICE ? k === env.VOICE : VOICES[k].ready()) || null} })();
const body = req => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > 262144) { no(new Error('too large')); req.destroy() } else c.push(d) }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c))) } catch { no(new Error('bad JSON')) } }); req.on('error', no) });
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const local = h => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h || '');
const server = http.createServer(async (req, res) => {
  const json = (c, o) => { res.writeHead(c, {'content-type': MIME.json, 'cache-control': 'no-store'}); res.end(JSON.stringify(o)) };
  try {
    /* only pages from this computer may talk to us (stops other websites and DNS tricks) */
    if (!local(req.headers.host)) return json(403, {error: 'local only'});
    const url = new URL(req.url, 'http://localhost'), o = req.headers.origin; if (o && !local(o.replace(/^http:\/\//, ''))) return json(403, {error: 'local only'});
    if (url.pathname === '/api/status') return json(200, await status());
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] || '')) return json(405, {error: 'POST JSON'});
      const q = await body(req), st = await status();
      if (url.pathname === '/api/tts') { const v = VOICES[st.voice]; if (!v) return json(501, {error: 'no voice'}); const text = str(q.text, 600).trim(); if (!text) return json(400, {error: 'no text'}); const [type, buf] = await v.say({text, voice: q.voice || {}, lang: q.lang === 'zh' ? 'zh' : 'en', mood: q.mood}); res.writeHead(200, {'content-type': type, 'cache-control': 'no-store'}); return res.end(buf) }
      if (url.pathname === '/api/chat') {
        const b = st.brains.some(x => x.id === q.brain) ? BRAINS[q.brain] : BRAINS[st.brain]; if (!b) return json(501, {error: 'no brain'});
        if (q.warm) { await b.warm?.({system: str(q.system, 20000)}); return json(200, {ok: true}) }
        const messages = (Array.isArray(q.messages) ? q.messages : []).slice(-40).map(m => ({role: m.role === 'assistant' ? 'assistant' : 'user', content: str(m.content, 8000)})).filter(m => m.content); while (messages[0]?.role === 'assistant') messages.shift(); if (!messages.length) return json(400, {error: 'no message'});
        res.writeHead(200, {'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no'}); const send = d => res.write('data: ' + JSON.stringify(d) + '\n\n'), stop = new AbortController; res.on('close', () => stop.abort());
        try { const model = await b.chat({session: str(q.session, 80) || 'page', system: str(q.system, 20000), messages, signal: stop.signal}, t => send({t})); send({done: true, model}) } catch (e) { if (!stop.signal.aborted) { console.error('chat:', e.message); send({error: e.message}) } } return res.end();
      }
      return json(404, {error: 'not found'});
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, {error: 'GET'});
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html', f = path.resolve(ROOT, rel); if (!f.startsWith(ROOT + path.sep) || !OPEN.includes(rel.split('/')[0]) || rel.split('/').some(s => s.startsWith('.'))) return json(404, {error: 'not found'});
    const buf = await readFile(f); res.writeHead(200, {'content-type': MIME[path.extname(f).slice(1)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff'}); res.end(req.method === 'HEAD' ? undefined : buf);
  } catch (e) { if (!res.headersSent) json(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500, {error: e.code === 'ENOENT' ? 'not found' : e.message}); else res.end() }
});
server.listen(PORT, '127.0.0.1', async () => { const s = await status(); console.log(`Stellae Live  →  http://localhost:${PORT}\n  brain: ${s.brains.map(b => b.name + (b.id === s.brain ? ' (in use)' : '')).join(', ') || 'none found, the page plays sample lines'}\n  voice: ${s.voice || "the browser's own"}`) });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stopCodex(); process.exit(0) });
