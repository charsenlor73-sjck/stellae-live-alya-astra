import {createStudio} from './studio.js';
import {Rig, PARAMS, IDS, DEF, EXPR, NAMES, clamp} from './rig.js'; import {character, look} from './character.js'; import {Brain, BeatParser, systemPrompt, EMOTIONS, GESTURES, needsArm} from './brain.js'; import {Voice} from './voice.js'; import {Director} from './director.js'; import {exportPack, importPack} from './pack.js';
const $ = s => document.querySelector(s), el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e }, store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('stellae-live:' + k)); localStorage.setItem('stellae-live:' + k, JSON.stringify(v)) } catch { return null } };
const T = {
  tag: ['Characters that act while your AI talks', '会演的 AI 角色：边说边动'], characters: ['Characters', '角色'], make: ['Make your own', '做我的角色'], import: ['Import', '导入'], export: ['Export', '导出'], auto: ['Auto camera', '自动镜头'], mesh: ['Mesh', '网格'], drop: ['Drop a character pack here', '把角色包放到这里'],
  t_link: ['Live link', '联动'], t_rig: ['Rig', '动作'], t_layers: ['Layers', '图层'], lead: ['Every sentence arrives with a tag. The tag drives face, body, voice and camera.', '模型每说一句，都带一个标签。标签同时驱动表情、动作、声音和镜头。'], live: ['Live parameters', '实时参数'], memory: ['Memory (this device only)', '记忆（只存在这台设备）'], forget: ['Clear', '清空'], panel: ['Live link', '联动面板'],
  full: ['Full', '全身'], half: ['Bust', '半身'], face: ['Face', '特写'], von: ['Voice on', '声音开'], voff: ['Voice off', '声音关'], ask: ['Say something to {n}…', '和{n}说点什么…'], load: ['Loading {n}', '正在加载{n}'], think: ['Thinking…', '在想…'], offline: ['Sample lines', '预设台词'], nomem: ['Nothing yet. Tell me something about you.', '还没有，跟我说说你自己吧。'],
  emotions: ['Emotions', '表情'], gestures: ['Gestures', '动作'], params: ['Parameters', '参数'], reset: ['Reset', '复位'], f_face: ['Face', '表情'], f_body: ['Body', '动作'], f_voice: ['Voice', '声音'], f_cam: ['Camera', '镜头'],
  saved: ['Saved. Bringing packs into the Stellae companion app is in the works (closed beta: stellae.world).', '已导出。角色包正在接入星黎陪伴应用（内测申请：stellae.world）。'], soft: ['Graphics acceleration is off, so the picture is a little softer. Restarting the browser usually brings it back.', '图形加速没有开，画面会稍软。重启浏览器通常就能恢复。'], bad: ['This pack cannot be opened: ', '这个角色包打不开：'], err: ['The model did not answer: ', '模型没有回应：'], copied: ['Copied', '已复制'], close: ['Close', '关闭'], copy: ['Copy prompt', '复制提示词'],
  offnote: ['No model is connected, so {n} plays sample lines. To talk for real, run the bridge on your computer:', '现在没有连接大模型，{n}说的是预设台词。想真正聊天，在你的电脑上运行：'],
};
const M = {ParamMouthOpenY: ['Mouth open', '嘴 开合'], ParamMouthForm: ['Mouth shape', '嘴 形状'], ParamBrowLY: ['Brows', '眉毛'], ParamEyeLOpen: ['Eyes', '眼睛'], ParamCheek: ['Blush', '脸红'], ParamAngleX: ['Head turn', '转头'], ParamAngleZ: ['Head tilt', '歪头'], ParamArmR: ['Arm', '手臂'], ParamHairBack: ['Hair', '头发'], ParamHipX: ['Weight', '重心']};
let lang = store('lang') || (/^zh/i.test(navigator.language) ? 'zh' : 'en'), chars = [], ch, lk, rig, busy = 0, abort, base = 'full', session = Math.random().toString(36).slice(2), sys = {}, last = null; const t = (k, o = {}) => (T[k]?.[lang === 'zh' ? 1 : 0] || k).replace(/\{(\w)\}/g, (_, x) => o[x] ?? ''), nm = k => NAMES[k]?.[lang === 'zh' ? 1 : 0] || k, me = () => ch.name[lang];
const brain = new Brain, voice = new Voice; let dir, studio; const cv = $('#cv');
const toast = (m, ms = 3600) => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms) };

/* the graphics process can crash while the page is open: draw again when it is back, start over when it is not */
let shown, lost; cv.addEventListener('webglcontextlost', e => { e.preventDefault(); clearTimeout(lost); lost = setTimeout(() => location.reload(), 4000) }); cv.addEventListener('webglcontextrestored', () => { clearTimeout(lost); if (shown) rig.load(shown.data, shown.images) });

/* ---------- characters ---------- */
const mem = () => store('mem:' + ch.id) || [], hist = () => store('chat:' + ch.id) || [];
async function open(c, lookId, quiet) {
  studio?.resume();
  const n = ++busy; dir?.stop(); abort?.abort(); cap(''); const L = $('#load'); L.firstChild.textContent = t('load', {n: c.name[lang]}); const bar = L.querySelector('i'); bar.style.width = '4%'; L.classList.remove('off'); cv.classList.add('off');
  let k; try { k = await look(c, lookId, p => { if (n === busy) bar.style.width = 4 + p * 96 + '%' }) } catch (e) { L.classList.add('off'); return toast(t('bad') + e.message) } if (n !== busy) return;
  const same = ch === c; ch = c; lk = k.id; document.documentElement.style.setProperty('--c', c.color);
  if (rig) { rig.load(k.data, k.images); rig.shot(base, {cut: true}) } else { rig = new Rig(cv, k.data, k.images); rig.shot(base, {cut: true}); size(); dir = new Director(rig, voice, on);
    studio = createStudio(rig, {
      interrupt() {
        busy++; abort?.abort(); dir.stop(); cap(''); last?.classList.remove('on');
      },
      camera(view, cut) { base = dir.home = view; rig.shot(view, {cut}); shots() },
      refresh(action, capture) {
        if (action === 'reset' || (capture && action === 'expression')) { $('#mesh').classList.remove('on'); layerPanel() }
        if (action !== 'camera' && action !== 'gesture') rigPanel();
        meter();
      },
    });
    window.__alyaTest = studio.api;
    requestAnimationFrame(tick); if (rig.gl.soft) toast(t('soft'), 6000) } shown = k;
  if (!same) { rig.motions = []; $('#log').replaceChildren(); sys = {}; warm() } if (!c.pack) store('last', [c.id, lk]); rig.setExpr('neutral'); studio.show(c); draw(); L.classList.add('off'); cv.classList.remove('off');
  if (k.data.restrainedIdle) {
    rig.resetRest(); rig.flags.idle = true; size(); rig.render();
  } else if (!quiet && !same) setTimeout(() => n === busy && say(c.greeting[lang]), 450); else rig.play('bounce');
}
/* let the model get ready while she says hello */
function warm() { if (!brain.online || !ch) return; const key = ch.id + lang; sys[key] ||= systemPrompt(ch, lang, mem()); fetch('/api/chat', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({warm: true, brain: brain.id, system: sys[key]})}).catch(() => { }) }
/* play a ready-made line through the same path the model uses */
function say(line) { studio.resume(); dir.begin(); const p = parser(); p.push(line); p.end(); dir.finish() }
const parser = () => new BeatParser(b => dir.push(b, /[\u4e00-\u9fff]/.test(b.text) ? 'zh' : 'en', ch.voice), f => { const m = mem(); if (!m.includes(f)) { store('mem:' + ch.id, [...m, f].slice(-14)); memory() } });
async function send(text, shown = text) {
  text = text.trim(); if (!text) return; studio.resume(); const n = ++busy; abort?.abort(); dir.stop(); abort = new AbortController; const sig = abort.signal; if (shown) note('me', shown); cap(t('think'), 'think'); dir.mood('listening'); const th = setTimeout(() => !dir.busy && n === busy && rig.setExpr('thinking', .8), 650);
  let raw = ''; const h = hist(), p = parser(); dir.begin(); const feed = d => { if (n !== busy) return; raw += d; p.push(d) };
  try {
    if (brain.online) { const key = ch.id + lang; sys[key] ||= systemPrompt(ch, lang, mem()); await brain.chat({session: session + key, system: sys[key], messages: [...h, {role: 'user', content: text}], signal: sig}, feed) } else await brain.sample(ch, lang, text, feed);
    if (n !== busy) return; p.end(); dir.finish(); if (brain.online) store('chat:' + ch.id, [...h, {role: 'user', content: text}, {role: 'assistant', content: raw}].slice(-40)); if (!raw.trim()) cap('');
  } catch (e) { if (sig.aborted || n !== busy) return; p.end(); dir.finish(); cap(''); toast(t('err') + e.message, 6000) } finally { clearTimeout(th); status() }
}

/* ---------- what you see while she talks ---------- */
const on = {
  beat(b) { if (last) last.classList.remove('on'); last = card(b); $('#log').append(last); while ($('#log').children.length > 60) $('#log').firstChild.remove(); $('#log').scrollTop = 1e6; cap(b.text) },
  speak(b, d) { const u = last?.querySelector('u'); if (u) u.animate([{transform: 'scaleX(0)'}, {transform: 'scaleX(1)'}], {duration: d * 1000, fill: 'forwards'}); const v = last?.querySelector('.v'); if (v) v.textContent = d.toFixed(1) + ' s' },
  camera(s) { const c = last?.querySelector('.c'); if (c) c.textContent = t({knee: 'full'}[s] || s); shots() },
  end() { last?.classList.remove('on'); shots(); setTimeout(() => !dir.busy && !$('#cap').classList.contains('think') && cap(''), 1800) },
};
function card(b) { const f = (k, v, c = '') => el('em', {}, t(k), el('b', {textContent: v, className: c})); return el('div', {className: 'beat on'}, el('code', {textContent: `[${b.emotion} ${b.strength}${b.gesture ? ' ' + b.gesture : ''}]`}), el('p', {textContent: b.text}), el('div', {}, f('f_face', `${nm(b.emotion)} ${Math.round(b.strength * 100)}%`), ...(b.gesture ? [f('f_body', nm(b.gesture))] : []), f('f_voice', '…', 'v'), f('f_cam', t({knee: 'full'}[rig.shotName] || rig.shotName), 'c')), el('u')) }
function note(c, m) { $('#log').append(el('div', {className: c, textContent: m})); $('#log').scrollTop = 1e6 }
function cap(m, c = '') { const e = $('#cap'); e.className = c; const w = m.match(/[\u3040-\u9fff]|[^\s\u3040-\u9fff]+\s*|\s+/g) || []; e.replaceChildren(...w.map((x, i) => { const s = el('span', {textContent: x}); s.style.animationDelay = Math.min(i * 32, 900) + 'ms'; return s })) }
function memory() { const m = mem(); $('#mem').replaceChildren(...(m.length ? m.map(x => el('span', {textContent: x})) : [t('nomem')])); $('#forget').hidden = !m.length && !hist().length }

/* ---------- panels ---------- */
function draw() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'; document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t)); $('#lang').textContent = lang === 'zh' ? 'English' : '中文'; $('#msg').placeholder = t('ask', {n: me()});
  $('#chars').replaceChildren(...chars.map(c => { const b = el('button', {className: c === ch ? 'on' : '', title: c.name[lang], onclick: () => c !== ch && open(c)}, el('img', {alt: '', src: c.avatar || c.dir + 'avatar.webp'}), el('div', {}, el('b', {textContent: c.name[lang]}), el('small', {textContent: c.role?.[lang] || ''}))); b.style.setProperty('--k', c.color); return b }));
  $('#looks').replaceChildren(...(ch.looks.length > 1 ? ch.looks.map(l => el('button', {className: l.id === lk ? 'on' : '', textContent: l.name[lang], onclick: () => l.id !== lk && open(ch, l.id)})) : []));
  $('#who b').textContent = me(); $('#who span').textContent = ch.tagline[lang]; $('#who small').textContent = ch.credit[lang]; $('#hints').replaceChildren(...(ch.hints?.[lang] || []).map(h => el('button', {textContent: h, onclick: () => { go(); send(h) }})));
  meters(); memory(); shots(); status(); sound(); rigPanel(); layerPanel();
}
function shots() { studio?.sync(); const cur = {knee: 'full'}[rig?.shotName] || rig?.shotName; $('#shots').replaceChildren(...['full', 'half', 'face'].map(s => el('button', {className: s === cur ? 'on' : '', textContent: t(s), onclick: () => { base = dir.home = s; rig.shot(s, {cut:studio.frozen}); if (studio.frozen) rig.render(); shots() }}))) }
function meters() { $('#meters').replaceChildren(...Object.keys(M).map(k => { const d = el('div', {textContent: M[k][lang === 'zh' ? 1 : 0]}, el('i')); d.dataset.k = k; return d })) }
function meter() { for (const d of $('#meters').children) { const p = DEF[d.dataset.k], a = (Math.min(0, 0) - p.min) / (p.max - p.min), b = clamp((rig.v[d.dataset.k] - p.min) / (p.max - p.min), 0, 1), i = d.lastChild; i.style.setProperty('--a', Math.min(a, b) * 100 + '%'); i.style.setProperty('--w', Math.abs(b - a) * 100 + '%') } }
function status() { const b = brain.info, e = $('#brain'); e.classList.toggle('live', !!b); e.lastChild.textContent = b ? b.name + (b.model ? ' · ' + b.model : '') : t('offline') }
function sound() { $('#snd').textContent = t(voice.on && voice.ready ? 'von' : 'voff'); $('#snd').classList.toggle('on', !!(voice.on && voice.ready)) }
function rigPanel() {
  const chip = (k, f) => el('button', {textContent: nm(k), onclick: e => { go(); studio.resume(); f(k); if (EXPR[k]) $('#rig').querySelectorAll('[data-e]').forEach(b => b.classList.toggle('on', b === e.currentTarget)) }});
  const lab = p => lang === 'zh' ? DEF[p].name : p.replace('Param', '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const ex = EMOTIONS.map(k => {
    const b = chip(k, name => rig.setExpr(name));
    b.dataset.e = k;
    b.classList.toggle('on', k === rig.expr);
    return b;
  }), act = k => dir.gesture(k, true);
  const available = GESTURES.filter(k => !needsArm(k) || rig.poses[k]);
  $('#rig').replaceChildren(el('h3', {textContent: t('emotions')}), el('div', {className: 'chips'}, ...ex), el('h3', {textContent: t('gestures')}), el('div', {className: 'chips'}, ...available.map(k => chip(k, act))), el('h3', {}, t('params'), el('button', {textContent: t('reset'), onclick: () => { studio.animate(); rig.over = {}; rigPanel() }})),
    ...PARAMS.flatMap(g => g[1]).map(([k]) => { const p = DEF[k], o = el('output', {textContent: ''}), i = el('input', {type: 'range', min: p.min, max: p.max, step: k === 'ParamMouthStyle' ? 1 : (p.max - p.min) / 200, value: rig.over[k] ?? p.def, oninput: () => { studio.animate(); rig.over[k] = +i.value; o.textContent = (+i.value).toFixed(p.max > 5 ? 0 : 2) }}); i.setAttribute('aria-label', lab(k)); return el('label', {className: 'sl'}, el('span', {textContent: lab(k)}), i, o) }));
}
function layerPanel() { const L = rig.layers.filter(l => rig.images[l.id]); $('#layers').replaceChildren(el('h3', {textContent: `${t('t_layers')} · ${L.length}`}), el('div', {}, ...L.map(l => el('button', {className: rig.vis[l.id] ? '' : 'no', title: l.id, onmouseenter: () => { rig.hover = l.id }, onmouseleave: () => { rig.hover = null }, onclick: e => { rig.vis[l.id] = !rig.vis[l.id]; if (studio.frozen) rig.render(); e.currentTarget.classList.toggle('no', !rig.vis[l.id]) }}, el('img', {src: rig.images[l.id].src, alt: '', loading: 'lazy'}), el('span', {textContent: l.id}))))) }
$('#tabs').onclick = e => { const p = e.target.dataset.p; if (!p) return; document.querySelectorAll('#tabs button,.page').forEach(x => x.classList.toggle('on', x.id === p || x.dataset.p === p)) };

/* ---------- controls ---------- */
const go = () => { if (!voice.ready) { voice.ready = true; if (store('voice') === false) voice.on = false; voice.unlock(); sound() } else voice.unlock() };
$('#ask').onsubmit = e => { e.preventDefault(); go(); const i = $('#msg'); send(i.value); i.value = '' }; $('#msg').oninput = () => { studio?.resume(); dir?.mood('listening') };
$('#snd').onclick = () => { if (!voice.ready) { go(); voice.on = true } else { voice.on = !voice.on; if (!voice.on) voice.stop() } store('voice', voice.on); sound() };
$('#auto').onclick = e => { dir.auto = !dir.auto; e.currentTarget.classList.toggle('on', dir.auto) }; $('#mesh').onclick = e => { rig.flags.mesh = !rig.flags.mesh; if (studio.frozen) rig.render(); e.currentTarget.classList.toggle('on', rig.flags.mesh) };
$('#lang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; store('lang', lang); draw() }; $('#sheet').onclick = () => $('#right').classList.toggle('up');
$('#forget').onclick = () => { store('mem:' + ch.id, []); store('chat:' + ch.id, []); sys = {}; session = Math.random().toString(36).slice(2); $('#log').replaceChildren(); memory() };
$('#brain').onclick = e => { const m = $('#menu'); if (!m.hidden) return m.hidden = true; const r = e.currentTarget.getBoundingClientRect(), pick = id => () => { brain.id = id; m.hidden = true; status(); toast(id ? brain.info.name : t('offline')) }; m.replaceChildren(...brain.status.brains.map(b => el('button', {onclick: pick(b.id)}, b.name, el('small', {textContent: b.model || ''}))), el('button', {onclick: pick(null)}, t('offline')), ...(brain.status.brains.length ? [] : [el('p', {textContent: t('offnote', {n: me()})}), el('p', {}, el('code', {textContent: 'node bridge/server.mjs'}))])); m.hidden = false; m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - 270)) + 'px' };
addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#brain')) $('#menu').hidden = true; if (!e.target.closest('#right,#sheet')) $('#right').classList.remove('up') });
addEventListener('keydown', e => { if (e.key === 'Escape' && dir) { studio.resume(); busy++; abort?.abort(); dir.stop(); dir.rest(); cap('') } });
const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (SR) { const b = $('#mic'); b.hidden = false; let r; b.onclick = () => { go(); studio.resume(); if (r) return r.stop(); dir.stop(); r = new SR; r.lang = lang === 'zh' ? 'zh-CN' : 'en-US'; r.interimResults = true; b.classList.add('on'); rig.setExpr('listening', 1); r.onresult = e => { $('#msg').value = [...e.results].map(x => x[0].transcript).join(''); if (e.results[e.results.length - 1].isFinal) $('#ask').requestSubmit() }; r.onend = r.onerror = () => { b.classList.remove('on'); r = null }; r.start() } }

/* ---------- pointer: eyes follow, touches get an answer ---------- */
const TOUCH = {head: ['_head', 'pats your head', '摸了摸你的头'], hair: ['_head', 'plays with your hair', '拨了拨你的头发'], cheekL: ['_cheekL', 'pokes your cheek', '戳了戳你的脸'], cheekR: ['_cheekR', 'pokes your cheek', '戳了戳你的脸'], face: ['blink', 'waves a hand in front of you', '在你面前晃了晃手'], armL: ['_arm', 'takes your hand', '牵了牵你的手'], armR: ['_arm', 'takes your hand', '牵了牵你的手'], skirt: ['_skirt', 'straightens your skirt hem', '帮你理了理裙摆'], body: ['tilt', 'taps your shoulder', '拍了拍你的肩'], legs: ['_skirt', 'points at your shoes', '指了指你的鞋子']}; let touched = 0;
const pos = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k] };
$('#stage').addEventListener('pointermove', e => { if (!rig || studio.active) return; const [x, y] = rig.toImage(...pos(e)); rig.look = {x: clamp((x - 637) / 1100, -1, 1), y: clamp((430 - y) / 900, -1, 1), on: true}; cv.style.cursor = e.target === cv && rig.hit(...pos(e)) ? 'pointer' : '' }); $('#stage').addEventListener('pointerleave', () => { if (rig) rig.look.on = false });
cv.onclick = e => { go(); studio.resume(); const k = rig.hit(...pos(e)), a = TOUCH[k]; if (!a) return; rig.play(a[0]); const now = performance.now(); if (dir.busy || now - touched < 1500) return; touched = now; const w = a[lang === 'zh' ? 2 : 1]; note('note', lang === 'zh' ? '你' + w.replace('你', me()) : 'You ' + w.replace(/^(\w+?)s /, '$1 ').replace('your', me() + '’s')); send(`(${w})`, '') };

/* ---------- packs ---------- */
async function load(f) { try { const c = await importPack(f); c.avatar = c.head.front.find(l => l.id === 'hair_bangs')?.src; c.avatar = await shot(c); chars = [...chars.filter(x => x.id !== c.id), c]; await open(c) } catch (e) { toast(t('bad') + e.message, 6000) } }
async function shot(c) { const k = await look(c), v = el('canvas', {width: 200, height: 200}), r = new Rig(v, k.data, k.images); r.shot('face', {cut: true}); for (let i = 0; i < 30; i++) r.step(1 / 60); r.render(); const u = v.toDataURL('image/webp', .9); r.gl.getExtension('WEBGL_lose_context')?.loseContext(); return u }
$('#imp').onclick = () => $('#file').click(); $('#file').onchange = e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = '' };
$('#exp').onclick = async () => { const b = await exportPack(ch), a = el('a', {href: URL.createObjectURL(b), download: ch.id.replace('pack-', '') + '.stellae.zip'}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); toast(t('saved'), 7000) };
let over = 0; addEventListener('dragenter', e => { e.preventDefault(); over++; $('#drop').classList.add('on') }); addEventListener('dragover', e => e.preventDefault()); addEventListener('dragleave', () => { if (--over <= 0) $('#drop').classList.remove('on') }); addEventListener('drop', e => { e.preventDefault(); over = 0; $('#drop').classList.remove('on'); const f = e.dataTransfer.files[0]; if (f) load(f) });
$('#make').onclick = () => { const zh = lang === 'zh', d = $('#dlg'), P = zh ? '阅读这个仓库里的 AGENTS.md，把我的图片 my-character.png 做成一个 Stellae Live 角色。画图用你自带的图片工具，每一步都要看图检查，最后打包成 .stellae.zip。' : 'Read AGENTS.md in this repo and turn my picture my-character.png into a Stellae Live character. Draw the layers with your image tool, look at the result of every step, and finish with a .stellae.zip pack.';
  const S = zh ? [['下载这个项目', '在 GitHub 上下载，放到你的电脑里。'], ['把图片交给 AI 编程助手', '准备一张正面全身图。用 Codex、Claude Code 这类能画图、能运行代码的助手打开项目，发这句话：'], ['把角色包拖进来', '助手会画出 20 张左右的分层图、完成绑定，并生成 .stellae.zip。拖到这个页面，就能和角色对话。']] : [['Get the project', 'Download it from GitHub to your computer.'], ['Give one picture to a coding agent', 'Use a front-facing, full-body picture. Open the project in an agent that can draw and run code, such as Codex or Claude Code, and send:'], ['Drop the pack here', 'The agent draws about 20 layers, rigs them and writes a .stellae.zip. Drop it on this page and start talking.']];
  d.replaceChildren(el('h2', {textContent: zh ? '一张图，做出会聊天的角色' : 'One picture in, a talking character out'}), el('p', {textContent: zh ? '请只用你自己画的、生成的，或者拿到授权的形象。' : 'Please only use characters you drew, generated or have permission to use.'}), el('ol', {}, ...S.map((s, i) => el('li', {}, el('div', {}, el('b', {textContent: s[0]}), el('div', {textContent: s[1]}), ...(i === 1 ? [el('pre', {textContent: P})] : []))))), el('div', {className: 'row'}, el('button', {className: 'wide', textContent: t('copy'), onclick: () => navigator.clipboard.writeText(P).then(() => toast(t('copied')))}), el('button', {className: 'wide dark', textContent: t('close'), onclick: () => d.close()}))); d.showModal() };

/* ---------- loop ---------- */
function size() {
  const stage = $('#stage'), k = rig.gl.soft ? 1 : Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(2, stage.clientWidth), h = Math.max(2, stage.clientHeight);
  cv.width = Math.round(w * k);
  cv.height = Math.round(h * k);
  const mobile = matchMedia('(max-width:820px)').matches;
  rig.pad = [Math.min(.23, (mobile || w <= 520 ? 49 : 14) / h), Math.min(.4, (mobile ? 84 : 98) / h)];
  if (rig.cam) rig.shot(rig.shotName, {cut:true});
  if (studio?.frozen) rig.render();
}
new ResizeObserver(() => rig && size()).observe($('#stage'));
let t0 = 0, fr = 0; function frame(dt) { dir.frame(); rig.step(dt); rig.render(); if (fr++ % 3 === 0) { meter(); studio.sync() } } function tick(now) { if (!X.manual && !studio.frozen) { const dt = Math.min(.05, (now - t0) / 1000 || .016); t0 = now; if (!document.hidden) frame(dt) } requestAnimationFrame(tick) }
const X = window.stellae = {frame, send, say, open, load, voice, brain, get rig() { return rig }, get dir() { return dir }, get chars() { return chars }, get lang() { return lang }, manual: false};   // handy in the console and for recording
(async () => {
  // GitHub Pages is static. Only installations with a server can host the bridge.
  if (!location.hostname.endsWith('.github.io')) {
    brain.connect().then(s => { if (s.voice) voice.mode = 'bridge'; status(); warm() });
  }
  const ids = await (await fetch('characters/index.json')).json(); chars = await Promise.all(ids.map(i => character(i))); const [a, b] = store('last') || []; await open(chars.find(c => c.id === a) || chars[0], b); X.ready = true;
})().catch(e => { $('#load p').textContent = e.message; console.error(e) });
