/* Contact sheet of a character: node tools/look.mjs <id> [look]   ->  work/<id>/look.jpg. Uses Chrome, Chromium, Edge or optional @napi-rs/canvas. */
import {spawn} from 'node:child_process'; import {createServer} from 'node:http'; import {existsSync, statSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'; import {tmpdir} from 'node:os'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [id, look] = process.argv.slice(2); if (!/^[a-z0-9-]+$/.test(id || '')) { console.error('usage: node tools/look.mjs <id> [look]'); process.exit(1) }
const J = JSON.parse(readFileSync(`${ROOT}/characters/${id}/character.json`)), L = look || J.looks[0].id;
const bin = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'};
const srv = createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT + path.sep) || !existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, {'content-type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)) });

function sheet(r, avatar) {
  if (r.gl.soft) r.gl.fixed = true;
  const c = r.cv, out = document.createElement('canvas');
  const tiles = [
    ['calm','face'], ['laughing','face','happy'], ['sad','face','sad'], ['blink','face'],
    ['turn left','face'], ['turn right','face'], ['down','face'], ['surprised','half','surprised'],
    ['wave','knee'], ['talk','knee'], ['bust','half','smile'], ['full','full']
  ];
  const gaze = {'turn left': [-1,0], 'turn right': [1,0], down: [0,-1]};
  const w = avatar ? 200 : c.width, h = avatar ? 200 : c.height;
  if (avatar) c.width = c.height = 400;
  out.width = avatar ? w : w*4; out.height = avatar ? h : h*3;
  const g = out.getContext('2d');
  for (const [i,[name,shot,expression]] of (avatar ? [['avatar','face','smile']] : tiles).entries()) {
    r.resetRest(); r.shot(shot, {cut:true});
    if (expression) r.setExpr(expression);
    if (gaze[name]) { const [x,y] = gaze[name]; r.look = {x,y,on:true} }
    if (r.poses[name]) r.setPose(name);
    for (let j=0; j<80; j++) r.step(1/60);
    if (name === 'blink') { r.blinkT = .09; r.step(1/60) }
    r.render();
    const x = i%4*w, y = (i>>2)*h;
    if (!avatar) { g.fillStyle = '#7a8197'; g.fillRect(x,y,w,h) }
    g.drawImage(c,x,y,w,h);
    if (!avatar) { g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText(name,x+12,y+28) }
  }
  return out.toDataURL(avatar ? 'image/webp' : 'image/jpeg', .9);
}
async function save(render) {
  const face = `${ROOT}/characters/${id}/avatar.webp`, data = await render(false);
  if (!existsSync(face) || statSync(face).mtimeMs < statSync(face.replace('avatar.webp','character.json')).mtimeMs)
    writeFileSync(face, Buffer.from((await render(true)).split(',')[1], 'base64'));
  mkdirSync(`${ROOT}/work/${id}`, {recursive:true});
  writeFileSync(`${ROOT}/work/${id}/look.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  console.log(`work/${id}/look.jpg`);
}
let offline = !bin || process.env.STELLAE_CANVAS === '1';
if (!offline) {
  try { await new Promise((ok, no) => srv.once('error', no).listen(0, '127.0.0.1', ok)) }
  catch (e) { if (!['EACCES', 'EPERM'].includes(e.code)) throw e; offline = true }
}
if (offline) {
  const {canvasRig} = await import('./look-canvas.mjs');
  const rig = await canvasRig(`${ROOT}/characters/${id}/`, J, L);
  console.log('Rendering offline with Canvas2D');
  await save(avatar => sheet(rig, avatar));
} else {
const prof = mkdtempSync(path.join(tmpdir(), 'stellae-')), p = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--window-size=520,640', '--force-device-scale-factor=1', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
const quit = c => { p.kill('SIGKILL'); srv.close(); setTimeout(() => { try { rmSync(prof, {recursive: true, force: true}) } catch {} process.exit(c) }, 300) };
try {
  const url = await new Promise((ok, no) => { let b = ''; p.stderr.on('data', d => { const m = (b += d).match(/ws:\/\/\S+/); if (m) ok(m[0]) }); setTimeout(() => no(new Error('Chrome did not start')), 15000) }), ws = new WebSocket(url); await new Promise(k => ws.onopen = k); let n = 0; const wait = new Map; ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m) };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const i = ++n; wait.set(i, m => m.error ? no(new Error(m.error.message)) : ok(m.result)); ws.send(JSON.stringify({id: i, method, params, sessionId})) });
  const {targetInfos} = await send('Target.getTargets'), {sessionId} = await send('Target.attachToTarget', {targetId: targetInfos.find(t => t.type === 'page').targetId, flatten: true}), ev = async x => { const r = await send('Runtime.evaluate', {expression: x, awaitPromise: true, returnByValue: true}, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value };
  await send('Page.navigate', {url: `http://127.0.0.1:${srv.address().port}/tests/rig.html?c=${id}&l=${L}&s=face`}, sessionId); for (let i = 0; i < 200 && !await ev('!!(window.XL||window.XERR)').catch(() => false); i++) await new Promise(k => setTimeout(k, 100)); const err = await ev('window.XERR||""'); if (err) throw new Error(err);
  await save(avatar => ev(`(${sheet})(XL.rig, ${avatar})`));
  quit(0);
} catch (e) { console.error(String(e.message || e)); quit(1) }
}
