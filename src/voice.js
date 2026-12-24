/* Voice and lip sync. Three sources, best one first: the bridge's speech service, the browser's own voice, or silent.
   With real audio the mouth follows the sound itself: loudness opens it, the balance of low and high tones shapes it. */
export class Voice {
  constructor() { this.mode = 'browser'; this.on = true; this.now = null }
  /* call from a click: browsers only allow sound after one */
  unlock() { if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C; this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = .5; this.an.connect(this.ctx.destination); this.wave = new Float32Array(1024); this.freq = new Uint8Array(512) } if (this.ctx.state === 'suspended') this.ctx.resume() }
  /* start fetching as soon as the sentence is known, so there is no gap between sentences */
  prepare(beat, lang, voice) {
    if (!this.ready || !this.on || this.mode !== 'bridge') return {beat, lang, voice};   /* ready = the visitor has clicked something */
    this.unlock(); const p = fetch('/api/tts', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({text: beat.text, lang, voice, mood: beat.emotion})}).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('voice ' + r.status))).then(b => this.ctx.decodeAudioData(b)).catch(e => { console.warn(e.message); return null });
    return {beat, lang, voice, audio: p};
  }
  async play(u, onStart) {
    const buf = u.audio && await u.audio; if (buf && this.on) return new Promise(ok => { const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.an); this.now = {kind: 'audio', stop: () => s.stop()}; s.onended = () => { this.now = null; ok() }; s.start(); onStart?.(buf.duration) });
    const zh = /[\u3040-\u9fff]/.test(u.beat.text), est = zh ? u.beat.text.length * .19 + .35 : u.beat.text.split(/\s+/).length * .34 + .35;
    if (this.ready && this.on && this.mode === 'browser' && window.speechSynthesis) { const done = await this.browser(u, zh, est, onStart); if (done) return }
    onStart?.(est); await this.fake(est);   /* silent: the mouth still moves with the words */
  }
  browser(u, zh, est, onStart) { return new Promise(ok => {
    const S = speechSynthesis, s = new SpeechSynthesisUtterance(u.beat.text), L = zh ? 'zh' : 'en', V = S.getVoices().filter(v => v.lang.toLowerCase().startsWith(L)); if (!V.length) return ok(false);
    s.voice = V.find(v => /xiaoxiao|xiaoyi|tingting|google|aria|jenny|samantha|ava|natural|premium|enhanced/i.test(v.name)) || V[0]; s.lang = s.voice.lang; s.pitch = u.voice?.pitch || 1.1; s.rate = u.voice?.rate || 1; let live = false; const t = setTimeout(() => { if (!live) { S.cancel(); ok(false) } }, 2500);
    s.onstart = () => { live = true; onStart?.(est); this.now = {kind: 'words', t0: performance.now(), stop: () => S.cancel()} }; s.onboundary = () => { if (this.now) this.now.t0 = performance.now() }; s.onend = () => { clearTimeout(t); this.now = null; ok(true) }; s.onerror = () => { clearTimeout(t); this.now = null; ok(live) }; S.speak(s) }) }
  fake(sec) { return new Promise(ok => { const t = setTimeout(end, sec * 1000), v = this; function end() { v.now = null; ok() } this.now = {kind: 'words', t0: performance.now(), stop: () => { clearTimeout(t); end() }} }) }
  stop() { this.now?.stop(); window.speechSynthesis?.cancel() }
  /* mouth for this frame: open 0..1, form -1 (round) .. 1 (wide), env = loudness for nods */
  mouth() {
    const n = this.now; if (!n) return null;
    if (n.kind === 'words') { const t = (performance.now() - n.t0) / 1000, o = Math.max(0, Math.sin(t * 17) * .5 + Math.sin(t * 10.3 + 1) * .3 + .18); return {open: o * .72, form: Math.sin(t * 6.1) * .35, env: o * .5} }
    this.an.getFloatTimeDomainData(this.wave); this.an.getByteFrequencyData(this.freq); return shape(this.wave, this.freq, this.ctx.sampleRate / 1024);
  }
}
export function shape(wave, freq, hz) {
  let e = 0; for (const v of wave) e += v * v; e = Math.sqrt(e / wave.length); const band = (a, b) => { let s = 0, i0 = Math.round(a / hz), i1 = Math.round(b / hz); for (let i = i0; i < i1; i++) s += freq[i]; return s / (i1 - i0) };
  const lo = band(250, 700), mid = band(800, 1700), hi = band(1900, 3400), env = Math.min(1, e * 6.5), sum = lo + mid + hi + 1;
  return {open: env < .06 ? 0 : Math.min(.95, Math.pow(env, .7) * (.55 + .75 * mid / sum)), form: Math.max(-.8, Math.min(.8, (hi - lo * .62) / sum * 2.6)), env};
}
