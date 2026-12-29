import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {BeatParser, CORE, EMOTIONS, STUDIO_GESTURES, emotionName, systemPrompt} from '../src/brain.js';
import {Director} from '../src/director.js';
import {Rig, EXPR, DEF, NAMES} from '../src/rig.js';
import {importPack, exportPack, unzip, zip} from '../src/pack.js';
import {look} from '../src/character.js';

const dir = id => fileURLToPath(new URL('../characters/' + id + '/', import.meta.url));
const character = id => JSON.parse(readFileSync(dir(id) + 'character.json'));
const alya = character('alya-astra');
const frames = (rig, n = 120) => { for (let i = 0; i < n; i++) rig.step(1/60) };

// Parameter and joint tests don't need a graphics device or a DOM.
class TestRig extends Rig {
  initGL() {}
  full(x, y) { return [x,y] }
}
function rigFor(ch) {
  const body = ch.looks[0];
  const r = new TestRig({width:360, height:720}, {...ch.head, layers:[]}, {});
  r.layers = body.layers;
  r.F = body.F;
  for (const l of body.layers) if (l.pose) r.poses[l.pose] = (r.poses[l.pose] || '') + l.side;
  r.shot('full', {cut:true});
  r.resetRest();
  return r;
}

test('both scripts use all 13 expressions and all eight studio gestures', () => {
  assert.equal(new Set(CORE).size, 13);
  assert.equal(new Set(STUDIO_GESTURES).size, 8);
  for (const name of [...CORE, ...STUDIO_GESTURES]) assert.ok(NAMES[name][1]);
  for (const lang of ['en','zh']) {
    const beats = [], parser = new BeatParser(b => beats.push(b));
    for (const line of [alya.greeting[lang], ...alya.samples[lang].map(s => s.say)]) {
      for (const c of line) parser.push(c);
      parser.end();
    }
    for (const b of beats) assert.ok(b.tag, b.text);
    for (const e of CORE) assert.ok(beats.some(b => b.emotion === e), e);
    for (const g of STUDIO_GESTURES) assert.ok(beats.some(b => b.gesture === g), g);
  }
  for (const [a,b] of Object.entries({calm:'neutral', smile:'smile', happy:'happy', laugh:'happy',
    blush:'shy', curious:'listening', thoughtful:'thinking', warm:'tender', playful:'tease'}))
    assert.equal(emotionName(a),b);
});

test('all 18 expression endpoints, spring impulses, and immediate reset', () => {
  const r = rigFor(alya);
  assert.equal(new Set(EMOTIONS).size,18);
  for (const e of EMOTIONS) {
    r.setExpr(e);
    frames(r);
    for (const [key,v] of Object.entries(EXPR[e])) {
      assert.ok(DEF[key], key);
      assert.ok(Math.abs(r.v[key] - v) < .001, e + ' ' + key);
    }
    assert.equal(r.v.ParamMouthStyle, EXPR[e].ParamMouthStyle ?? 0);
    assert.ok(Math.min(r.v.ParamEyeLOpen,r.v.ParamEyeROpen) >= .68, e);
    assert.equal(r.v.ParamSweat > 0, e === 'panic', e);
    assert.equal(r.v.ParamEyeShadow > 0, ['angry','contempt'].includes(e), e);
    assert.equal(r.eyeLightMix, e === 'neutral' ? 0 : 1, e);
  }
  for (const e of ['surprised', 'panic', 'shy']) {
    r.resetRest(); r.setExpr(e); frames(r, 4);
    assert.ok(Math.abs(r.v.ParamAhoge) > .15, e);
  }
  r.over.ParamEyeShadow = 1;
  r.setPose('guard'); r.talk.on = 1; r.look.on = true; r.play('bounce');
  frames(r, 30); r.resetRest();
  for (const k of ['AngleX','AngleY','AngleZ','ArmL','ArmR','Cheek','EyeShadow','Sweat','Ahoge','MouthOpenY'])
    assert.equal(r.v['Param'+k],0,k);
  assert.equal(r.pose,'');
  assert.equal(r.motions.length,0);
  assert.deepEqual(r.over,{});
  assert.equal(r.v.ParamEyeLOpen,1);
  assert.equal(r.eyeLightMix,0);
  r.play('_head');
  for (let i=0;i<145;i++) {
    frames(r,1);
    assert.ok(Math.min(r.v.ParamEyeLOpen,r.v.ParamEyeROpen) > .9);
  }
});

test('director pairs only available gestures and interrupted arms return to rest', () => {
  const r = rigFor(alya), d = new Director(r,{stop() {}});
  try {
    for (const [emotion, pose] of [['proud','point'],['tease','ojou'],['panic','cover']]) {
      d.act({emotion,strength:1});
      assert.equal(r.pose,pose);
      frames(r,48);
      assert.equal(r.arms.L.pose.pose,pose);
      assert.equal(r.arms.R.k,0);
    }
    r.setPose('guard');
    for (let j=0;j<55;j++) {
      r.step(1/60);
      if (r.arms.R.k > 0) assert.equal(r.arms.R.k,r.arms.L.k);
    }
    assert.equal(r.arms.L.k,1);
    assert.equal(r.arms.R.k,1);
    for (const l of r.layers.filter(l=>l.base==='arm')) assert.equal(r.poseA(l), Number(l.pose==='guard'));
    r.setPose('wave'); frames(r,8); r.setPose('talk'); frames(r,3); r.setPose(''); frames(r,28);
    for (const a of Object.values(r.arms)) { assert.equal(a.pose,null); assert.equal(a.k,0) }
    r.setExpr('neutral'); r.setPose('polite'); frames(r);
    assert.ok(r.v.ParamArmL < 0 && r.v.ParamArmR < 0);
    r.setPose('glance'); frames(r);
    assert.ok(r.v.ParamEyeBallX < 0 && r.v.ParamAngleX < 0);
  } finally { d.stop() }
  const old = character('claude'), legacy = rigFor(old);
  legacy.setPose('guard'); frames(legacy);
  assert.equal(legacy.pose,'');
  assert.doesNotMatch(systemPrompt(old,'en'), /\bpoint, ojou/);
});

async function packed(ch) {
  const paths = [...ch.head.back, ...ch.head.front, ...ch.looks.flatMap(l=>l.layers)]
    .map(l=>l.src).concat(Object.values(ch.head.lids),ch.looks.filter(l=>l.F).map(l=>l.F.map.file));
  const files = [...new Set(['character.json',...paths])].map(f=>[f,readFileSync(dir(ch.id)+f)]);
  return importPack(zip(files));
}

test('v1 pack manifest resolves complete optional layers and ordinary packs', async () => {
  for (const ch of [alya, character('claude')]) {
    const pack = await packed(ch);
    assert.equal(pack.format,'stellae-character/1');
    const saved = await exportPack(pack);
    assert.deepEqual(JSON.parse(new TextDecoder().decode((await unzip(saved)).get('character.json'))),ch);
    assert.equal((await importPack(saved)).id,pack.id);
    const {data} = await look(pack,null,null,async url=>{
      assert.ok(url.startsWith('blob:'));
      assert.ok((await (await fetch(url)).blob()).size);
    });
    if (ch === alya) {
      for (const id of ['arm_point','arm_ojou','arm_cover','arm_guardL','arm_guardR','blush','blush_lines','blush_heavy','sweat','eye_shadow'])
        assert.equal(data.layers.filter(l=>l.id===id).length,1,id);
      assert.deepEqual(data.layers.filter(l=>l.pose==='guard').map(l=>l.side).sort(),['L','R']);
    }
  }
});

let canvas;
try { canvas = createRequire(import.meta.url)('@napi-rs/canvas') } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
}
test('Alya keeps the original resting glint, an unbroken angry lip and the Shock highlight',
  {skip: !canvas && 'install the optional @napi-rs/canvas dependency for raster checks'}, async () => {
    const {canvasRig} = await import('../tools/look-canvas.mjs');
    const r = await canvasRig(dir(alya.id),alya,'main',600,660);
    r.gl.fixed = true;
    const g = r.cv.getContext('2d'), nose = r.draw.find(l=>l.id==='nose');
    r.resetRest();
    let neutral;
    for (const name of ['neutral','listening','shy','panic','angry','shock','neutral']) {
      r.setExpr(name);
      // Let the hair and ribbon springs settle after the last head turn.
      frames(r, name==='neutral' && neutral ? 600 : 120);
      r.render();
      const {s,ox,oy} = r.matrix();
      const [x,y] = r.deform(nose,nose.x+nose.w*.5,nose.y+nose.h*.36);
      const rgba = g.getImageData(ox+x*s,oy+y*s,1,1).data;
      assert.equal(Math.min(...rgba)>248,name==='neutral',name);
      if (name==='neutral') {
        const current = r.cv.toBuffer('image/png');
        if (neutral) assert.ok(current.equals(neutral),'neutral changed after returning from Shock');
        neutral = current;
      }
      if (name!=='angry' && name!=='shock') continue;
      const {width:w,height:h} = r.mc;
      const data = r.mc.getContext('2d').getImageData(0,0,w,h).data;
      const ink = new Uint8Array(w);
      let highlight = 0;
      for (let i=0;i<data.length;i+=4) {
        const col = (i/4)%w;
        ink[col] = Math.max(ink[col],data[i+3]);
        if (data[i+3]>192 && data[i+1]>245) highlight++;
      }
      if (name==='shock') assert.ok(highlight>100);
      else {
        assert.equal(highlight,0);
        const start = ink.findIndex(a=>a>198), end = ink.findLastIndex(a=>a>198);
        assert.ok(end-start>w/4 && ink.slice(start,end+1).every(a=>a>150),'gap in the angry lip');
      }
    }
  });

test('Canvas2D draws the new pack and then an ordinary one, with no blue blink pixels',
  {skip: !canvas && 'install the optional @napi-rs/canvas dependency for raster checks'}, async () => {
    const {canvasRig} = await import('../tools/look-canvas.mjs');
    const r = await canvasRig(dir(alya.id),alya,'main',600,660);
    r.gl.fixed = true;
    r.resetRest();
    const g = r.cv.getContext('2d');
    for (const openness of [1,.24,.13,.05,0]) {
      r.over = {ParamEyeLOpen:openness,ParamEyeROpen:openness};
      r.step(1/60); r.render();
      const {s,ox,oy} = r.matrix();
      const {data} = g.getImageData(ox+470*s,oy+426*s,330*s,105*s);
      let blue = 0;
      for (let i=0;i<data.length;i+=4) if (data[i+3]>150 && data[i+2]-data[i]>45) blue++;
      assert.ok(openness === 1 ? blue > 100 : blue === 0, openness+' open, '+blue+' blue pixels');
    }
    for (const p of STUDIO_GESTURES) {
      r.resetRest(); r.setPose(p); r.shot('half',{cut:true});
      frames(r,13); r.render(); frames(r,35); r.render();
      for (const l of r.draw.filter(l=>l.on)) assert.ok(l.vb.every(Number.isFinite),l.id);
    }
    const ch = await packed(character('claude'));
    const k = await look(ch,null,null,async url=>canvas.loadImage(Buffer.from(await (await fetch(url)).arrayBuffer())));
    r.load(k.data,k.images); r.resetRest();
    r.setPose('point'); r.shot('full',{cut:true}); frames(r,45); r.render();
    assert.equal(r.pose,'');
    assert.ok(r.draw.find(l=>l.id==='face').on);
  });
