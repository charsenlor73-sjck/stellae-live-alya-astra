/* What the model is told, and how its words turn into acting.
   The model puts one tag before every sentence:   [smile 0.8 wave] You came!
                                                    emotion · strength · gesture (optional)
   The tag never reaches the screen or the voice. The stream is cut into beats as it arrives, so she starts to act and speak
   after the first sentence, not after the whole answer. */
export const CORE = ['neutral', 'sigh', 'surprised', 'shy', 'proud', 'tender', 'angry', 'shock', 'deadpan', 'sad', 'contempt', 'tease', 'panic'];
export const EMOTIONS = [...CORE, 'listening', 'thinking', 'smile', 'happy', 'pout'];
export const STUDIO_GESTURES = ['point', 'ojou', 'cover', 'guard', 'polite', 'wave', 'talk', 'glance'];
export const needsArm = name => STUDIO_GESTURES.includes(name) && name !== 'polite' && name !== 'glance';
export const GESTURES = ['nod', 'shake', 'tilt', 'lean', 'bounce', 'breathe', 'gaze', 'away', 'breeze', ...STUDIO_GESTURES];
const LIKE = {joy: 'happy', joyful: 'happy', excited: 'happy', laugh: 'happy', love: 'tender', warm: 'tender', caring: 'tender', gentle: 'tender', comfort: 'tender', worried: 'sad', concerned: 'sad', cry: 'sad', annoyed: 'pout', curious: 'listening', attentive: 'listening', confused: 'thinking', thoughtful: 'thinking', embarrassed: 'shy', blush: 'shy', surprise: 'surprised', shocked: 'shock', smug: 'proud', confident: 'proud', calm: 'neutral', playful: 'tease'};
export const emotionName = name => EMOTIONS.includes(name) ? name : Object.hasOwn(LIKE, name) ? LIKE[name] : undefined;

export function systemPrompt(ch, lang, memory = []) {
  const now = new Date, zh = lang === 'zh';
  const poses = new Set(ch.looks?.flatMap(l => l.layers?.map(a => a.pose) || []));
  const gestures = GESTURES.filter(g => !needsArm(g) || poses.has(g));
  const directions = {wave:'wave to greet', talk:'talk for an open palm', point:'point with proud',
    ojou:'ojou with tease', cover:'cover with panic', guard:'guard when recoiling'};
  const examples = Object.entries(directions).filter(([name]) => poses.has(name)).map(([,text]) => text);
  return `${ch.persona[lang]}

You are on screen as an animated character with a face, a body and a voice. The person sees and hears you act while you talk.

HOW TO WRITE
- Put a tag before every sentence: [emotion strength gesture]. Example: [smile 0.8 ${poses.has('wave') ? 'wave' : 'nod'}] ${zh ? '你来啦！' : 'You came!'} [listening 0.6 tilt] ${zh ? '今天过得怎么样？' : 'How was your day?'}
- emotion is one of: ${EMOTIONS.join(', ')}
- strength is 0.3 to 1.
- Optional gesture choices are ${gestures.join(', ')}. Use glance for a sidelong look and polite for a reserved stance.${examples.length ? ' Try ' + examples.join(', ') + '.' : ''}
- Let the feeling change as the thought changes. Use a gesture on about half of the sentences.
- When you learn something worth remembering about the person (name, likes, plans, worries), add [remember: one short fact] at the very end. Never mention doing this.

HOW TO TALK
- Reply in ${zh ? 'Simplified Chinese' : 'English'} unless the person clearly uses another language.
- Spoken words only: 1 to 4 short sentences. No lists, no markdown, no emoji, no stage directions outside the tag.
- React to what they said first, then add something of your own. Ask at most one question.
- Text in (round brackets) from the person describes what they do to you, such as a pat on the head. React to it in character.
- You are an AI character and say so plainly if someone sincerely asks. If someone seems to be in danger or thinking of hurting themselves, be warm and direct, and encourage them to contact local emergency services or someone they trust right now.
- Keep it friendly and suitable for everyone. Turn sexual requests down lightly and change the subject.

RIGHT NOW: ${now.toLocaleString(zh ? 'zh-CN' : 'en-US', {weekday: 'long', hour: '2-digit', minute: '2-digit', month: 'long', day: 'numeric'})}.${memory.length ? `\nWHAT YOU REMEMBER ABOUT THEM: ${memory.join('; ')}` : ''}`;
}

/* Feed it text as it streams in; it calls onBeat({emotion, strength, gesture, text, tag}) once per sentence and onMemory(fact). */
const SENTENCE = /^([\s\S]*?(?:[。！？!?]+|(?<!\b(?:Mr|Mrs|Ms|Dr|St|vs))[.](?=\s|$)|\n)["”’』」)）]*)(?=[^。！？!?."”’』」)）])/;
export class BeatParser {
  constructor(onBeat, onMemory) { Object.assign(this, {onBeat, onMemory, buf: '', cur: {emotion: 'smile', strength: .5, gesture: '', tag: ''}, text: ''}) }
  push(t) { this.buf += t; this.run(false) }
  end() { this.run(true); this.flush() }
  run(last) {
    for (;;) {
      const i = this.buf.search(/[\[【]/); if (i < 0) { this.add(this.buf); this.buf = ''; return }
      if (i > 0) { this.add(this.buf.slice(0, i)); this.buf = this.buf.slice(i) }
      const j = this.buf.search(/[\]】]/); if (j < 0) { if (last || this.buf.length > 200) { this.add(this.buf.replace(/[\[【]/g, '')); this.buf = ''; } return }
      const raw = this.buf.slice(1, j).trim(); this.buf = this.buf.slice(j + 1); const mem = /^remember\s*[:：]\s*(.+)/i.exec(raw); if (mem) { this.flush(); this.onMemory?.(mem[1].trim()); continue }
      const tag = this.tag(raw); if (tag) { this.flush(); this.cur = tag }
    }
  }
  tag(raw) {
    const w = raw.toLowerCase().split(/[\s,，·|/]+/), e = emotionName(w[0]), g = w.find(x => GESTURES.includes(x)) || ''; if (!e && !g) return null;
    const n = parseFloat(w.find(x => /^[\d.]+$/.test(x))); return {emotion: e || this.cur.emotion, strength: Math.min(1, Math.max(.3, n || .7)), gesture: g, tag: raw};
  }
  /* cut at sentence ends, so the voice can start early. Very short pieces ("Wow!") stay with the next sentence, and an ellipsis is a pause, not an end */
  add(t) {
    this.text += t; let from = 0, m; while ((m = SENTENCE.exec(this.text.slice(from)))) {
      const s = this.text.slice(0, from + m[1].length), z = (s.match(/[\u3040-\u9fff]/g) || []).length; if (z ? z < 4 : s.trim().split(/\s+/).length < 2) { from = s.length; continue }
      this.text = this.text.slice(s.length); from = 0; this.emit(s);
    }
  }
  flush() { this.emit(this.text); this.text = '' }
  emit(t) {
    t = t.replace(/[*_#`]+/g, '').replace(/\s+/g, ' ').trim(); if (!/[\p{L}\p{N}]/u.test(t)) return;
    this.onBeat({...this.cur, text: t}); this.cur = {...this.cur, gesture: '', tag: ''};
  }
}

/* ---------- where the words come from ---------- */
export class Brain {
  constructor() { this.status = {brains: [], brain: null, voice: null}; this.id = null }
  async connect() { try { const r = await fetch('/api/status', {signal: AbortSignal.timeout(20000)}); if (r.ok && /json/.test(r.headers.get('content-type'))) { this.status = await r.json(); this.id = this.status.brain } } catch { } return this.status }
  get online() { return !!this.id }
  get info() { return this.status.brains.find(b => b.id === this.id) }
  async chat({session, system, messages, signal}, onText) {
    const r = await fetch('/api/chat', {method: 'POST', signal, headers: {'content-type': 'application/json'}, body: JSON.stringify({brain: this.id, session, system, messages})});
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); const d = new TextDecoder, rd = r.body.getReader(); let b = '';
    for (;;) { const {done, value} = await rd.read(); if (done) return; b += d.decode(value, {stream: true}); let i; while ((i = b.indexOf('\n\n')) >= 0) { const m = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); if (m.error) throw new Error(m.error); if (m.t) onText(m.t); if (m.done) { if (m.model && this.info) this.info.model = m.model; return } } }
  }
  /* no model connected: sample lines written in the character's profile, played through exactly the same path */
  async sample(ch, lang, text, onText) {
    const D = ch.samples?.[lang] || [], hit = D.find(s => s.on && new RegExp(s.on, 'i').test(text)), rest = D.filter(s => !s.on); this.n = (this.n ?? -1) + 1; const line = (hit || rest[this.n % rest.length] || {say: '[smile 0.6] …'}).say;
    await new Promise(r => setTimeout(r, 420)); for (let i = 0; i < line.length; i += 3) { onText(line.slice(i, i + 3)); await new Promise(r => setTimeout(r, 14)) }
  }
}
