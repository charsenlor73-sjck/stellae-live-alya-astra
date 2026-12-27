/* The link between words and body: takes beats, plays them one after another, and moves face, gesture, voice, mouth and camera together. */
import {emotionName, needsArm, STUDIO_GESTURES} from './brain.js';
const POSE = {wave: 2.3, talk: 3.2, point: 2.7, ojou: 2.6, cover: 2.5, guard: 2.2, polite: 2.8, glance: 1.8};
const PAIRS = {proud: 'point', tease: 'ojou', panic: 'cover'};
const CLOSE = new Set(['tender', 'shy', 'sad', 'surprised', 'sigh', 'angry', 'shock', 'deadpan', 'contempt', 'tease', 'panic']);
const WIDE = {wave: 'knee', talk: 'knee', point: 'knee', guard: 'knee', polite: 'full', bounce: 'full', lean: 'half', ojou: 'half', cover: 'half', glance: 'half'};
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
    const emotion = emotionName(b.emotion), pair = PAIRS[emotion];
    const request = b.gesture || pair || '';
    const gesture = needsArm(request) && !this.rig.poses[request] ? '' : request;
    this.rig.setExpr(emotion, b.strength);
    this.gesture(gesture);
    if (this.auto) this.camera(WIDE[gesture] || (b.strength >= .55 && CLOSE.has(emotion) && 'half') || this.home);
  }
  gesture(name, preview = false) {
    const rig = this.rig;
    clearTimeout(this.poseT);
    rig.setPose(STUDIO_GESTURES.includes(name) ? name : '');
    if (name) rig.play(name);
    if (!rig.pose) return;
    const wide = preview && this.home !== 'full' && WIDE[name] && WIDE[name] !== this.home;
    if (wide) { rig.shot(WIDE[name]); this.on.camera?.(WIDE[name]) }
    this.poseT = setTimeout(() => {
      rig.setPose('');
      if (wide && rig.shotName === WIDE[name]) { rig.shot(this.home); this.on.camera?.(this.home) }
    }, POSE[name] * 1000);
  }
  /* no more than one camera move every few seconds */
  camera(s, force) { const t = performance.now(), w = {face: 0, half: 1, knee: 2, full: 3}; if (this.home === 'half' || this.home === 'face') s = w[s] < w[this.home] ? s : this.home; if (s === this.rig.shotName || (!force && t - this.camAt < 2600)) return; this.camAt = t; this.rig.shot(s, {speed: 2.5}); this.on.camera?.(s) }
  rest() { clearTimeout(this.poseT); this.rig.setPose(''); this.rig.setExpr('listening', .8); if (this.auto) this.camera(this.home, true); this.on.end?.(); clearTimeout(this.calm); this.calm = setTimeout(() => { if (!this.busy) this.rig.setExpr('neutral') }, 6000) }
  stop() { this.gen++; this.q = []; this.busy = false; this.last = true; this.voice.stop(); clearTimeout(this.poseT); clearTimeout(this.calm); this.rig.setPose('') }
  /* once per frame, before rig.step */
  frame() { const m = this.voice.mouth(), t = this.rig.talk; t.on = m ? 1 : 0; if (m) { t.open += (m.open - t.open) * .55; t.form += (m.form - t.form) * .3; t.env = m.env } else { t.open *= .6; t.env *= .8 } }
}
