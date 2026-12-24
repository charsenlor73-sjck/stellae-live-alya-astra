/* The link between words and body: takes beats, plays them one after another, and moves face, gesture, voice, mouth and camera together. */
const POSE = {wave: 2.3, talk: 3.2}, CLOSE = {tender: 'half', shy: 'half', sad: 'half', surprised: 'half'}, WIDE = {wave: 'knee', talk: 'knee', bounce: 'full'};
export class Director {
  constructor(rig, voice, on = {}) { Object.assign(this, {rig, voice, on, q: [], busy: false, home: 'full', auto: true, camAt: 0, gen: 0}) }
  /* state while nobody is speaking */
  mood(name, k = .7) { if (!this.busy) { this.rig.setExpr(name, k); if (name !== 'listening') this.rig.setPose('') } }
  push(beat, lang, voice) { this.q.push({beat, u: this.voice.prepare(beat, lang, voice)}); if (!this.busy) this.loop() }
  finish() { this.last = true; if (!this.busy) this.rest() }
  begin() { this.last = false }
  async loop() {
    const g = ++this.gen; this.busy = true; let first = true;
    for (;;) {
      const it = this.q.shift(); if (!it) { if (this.last) break; await new Promise(r => setTimeout(r, 40)); if (g !== this.gen) return; continue }
      const {beat, u} = it, rig = this.rig; if (u.audio) await u.audio; if (g !== this.gen) return;
      this.act(beat); this.on.beat?.(beat); if (first) { first = false; this.on.start?.() }
      await this.voice.play(u, d => this.on.speak?.(beat, d)); if (g !== this.gen) return; await new Promise(r => setTimeout(r, 110)); if (g !== this.gen) return;
    }
    this.busy = false; this.rest();
  }
  act(b) {
    const rig = this.rig; rig.setExpr(b.emotion, b.strength); clearTimeout(this.poseT);
    if (POSE[b.gesture]) { rig.setPose(b.gesture); this.poseT = setTimeout(() => rig.setPose(''), POSE[b.gesture] * 1000) } else if (b.gesture) rig.play(b.gesture);
    if (this.auto) this.camera(WIDE[b.gesture] || (b.gesture === 'lean' ? 'half' : b.strength >= .55 && CLOSE[b.emotion]) || this.home);
  }
  /* no more than one camera move every few seconds */
  camera(s, force) { const t = performance.now(), w = {face: 0, half: 1, knee: 2, full: 3}; if (this.home === 'half' || this.home === 'face') s = w[s] < w[this.home] ? s : this.home; if (s === this.rig.shotName || (!force && t - this.camAt < 2600)) return; this.camAt = t; this.rig.shot(s, {speed: 2.5}); this.on.camera?.(s) }
  rest() { clearTimeout(this.poseT); this.rig.setPose(''); this.rig.setExpr('listening', .8); if (this.auto) this.camera(this.home, true); this.on.end?.(); clearTimeout(this.calm); this.calm = setTimeout(() => { if (!this.busy) this.rig.setExpr('neutral') }, 6000) }
  stop() { this.gen++; this.q = []; this.busy = false; this.last = true; this.voice.stop(); clearTimeout(this.poseT); this.rig.setPose('') }
  /* once per frame, before rig.step */
  frame() { const m = this.voice.mouth(), t = this.rig.talk; t.on = m ? 1 : 0; if (m) { t.open += (m.open - t.open) * .55; t.form += (m.form - t.form) * .3; t.env = m.env } else { t.open *= .6; t.env *= .8 } }
}
