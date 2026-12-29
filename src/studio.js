import {EMOTIONS, STUDIO_GESTURES, needsArm, emotionName} from './brain.js';
import {DEF, NAMES, clamp} from './rig.js';

const effects = {cheek: 'ParamCheek', lines: 'ParamBlushLines', shadow: 'ParamEyeShadow', sweat: 'ParamSweat'};
const cameras = {full: 'full', bust: 'half', half: 'half', face: 'face'};

// The dock animates between selections. The public test API instead presents a
// fixed instant on the same timeline, independent of frame rate and mouse input.
export function createStudio(rig, {interrupt, camera, refresh}) {
  const dock = document.querySelector('#studio');
  const find = selector => dock.querySelector(selector);
  const toggle = find('#studioToggle'), controls = find('#studioControls');
  const buttons = selector => [...dock.querySelectorAll(selector)];
  let active = false, frozen = false, idle = true;

  function expand(open) {
    controls.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  expand(matchMedia('(min-width:1181px) and (min-height:740px)').matches);
  toggle.onclick = () => expand(controls.hidden);

  function select(group, kind, names) {
    for (const name of names) {
      const button = document.createElement('button');
      button.dataset[kind] = name;
      button.textContent = NAMES[name][1];
      button.title = NAMES[name].join(' · ');
      find(group).append(button);
    }
  }
  select('#studioExpressions', 'expression', EMOTIONS);
  select('#studioGestures', 'gesture', STUDIO_GESTURES);

  const choices = buttons('#studioControls button[data-expression], [data-gesture], [data-camera], [data-effect], [data-cheek]');
  const level = id => rig.over[id] ?? (rig.xpr[rig.expr][id] ?? 0) * rig.exprK;
  function sync() {
    if (dock.hidden) return;
    for (const button of choices) {
      const {expression, gesture, camera, effect, cheek} = button.dataset;
      if (effect === 'sweat') button.disabled = rig.expr !== 'panic' || rig.exprK <= .78;
      const pressed = expression ? expression === rig.expr : gesture ? gesture === rig.pose :
        camera ? cameras[camera] === rig.shotName : effect ? level(effects[effect]) > 0 :
        Number(cheek) === Math.ceil(level(effects.cheek));
      if (button.getAttribute('aria-pressed') !== String(pressed)) button.setAttribute('aria-pressed', String(pressed));
    }
    find('#resumeLive').disabled = !active;
  }
  function freeze(value) {
    frozen = value;
    if (rig.gl.soft) rig.gl.fixed = value;
  }
  function begin() {
    if (!active) {
      idle = rig.flags.idle;
      interrupt();
      rig.resetRest();
      active = true;
    }
    freeze(false);
  }
  function resume() {
    if (!active) return;
    active = false;
    freeze(false);
    rig.flags.idle = idle;
    rig.nextBlink = rig.t + 2.2;
    rig.setPose('');
    rig.setExpr('neutral');
    for (const id of Object.values(effects)) delete rig.over[id];
    sync();
  }
  function still() {
    const {expr, exprK, pose, over} = rig;
    rig.resetRest();
    rig.setExpr(expr, exprK);
    rig.setPose(pose);
    rig.over = over;
    // Advance only physics and easing. Render once at a repeatable phase.
    for (let i = 0; i < 120; i++) rig.step(1 / 60);
    rig.shot(rig.shotName, {cut:true});
    freeze(true);
    rig.render();
  }
  function apply(action, value, capture = false) {
    begin();
    if (action === 'expression') {
      const [name, strength] = value;
      // A captured expression must not inherit a hidden layer, slider lock,
      // mesh or a hand covering the mouth from a previous test.
      if (capture) {
        rig.flags.mesh = false;
        rig.vis = {...rig.vis0};
        rig.over = {};
        rig.setPose('');
      } else {
        for (const id of Object.values(effects)) delete rig.over[id];
      }
      rig.setExpr(name, strength);
    } else if (action === 'gesture') {
      rig.setPose(value);
      if (!capture) rig.play(value);
    } else if (action === 'effects') {
      for (const [key, level] of Object.entries(value)) {
        if (!Object.hasOwn(effects, key)) continue;
        const id = effects[key];
        if (level == null) delete rig.over[id];
        else if (Number.isFinite(+level)) rig.over[id] = clamp(+level, 0, DEF[id].max);
      }
    } else if (action === 'camera') {
      camera(cameras[value], capture);
    } else if (action === 'reset') {
      rig.resetRest();
      rig.flags.mesh = false;
      rig.vis = {...rig.vis0};
      camera('full', true);
      freeze(true);
      rig.render();
    }
    if (capture && !frozen) still();
    sync();
    refresh(action, capture);
  }
  const api = {
    setExpression(name, strength = 1) {
      const expression = emotionName(name);
      if (expression && Number.isFinite(strength)) apply('expression', [expression, strength], true);
    },
    setGesture(name = '') { if (!name || STUDIO_GESTURES.includes(name)) apply('gesture', name, true) },
    setOverlays(values = {}) { apply('effects', values, true) },
    setCamera(view) { if (Object.hasOwn(cameras, view)) apply('camera', view, true) },
    resetRest() { apply('reset') },
    resume,
  };
  controls.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const {expression, gesture, camera, effect, cheek} = button.dataset;
    if (expression) apply('expression', [expression, 1]);
    else if (gesture) apply('gesture', active && gesture === rig.pose ? '' : gesture);
    else if (camera) apply('camera', camera);
    else if (cheek !== undefined) apply('effects', {cheek, lines: 0});
    else if (effect) apply('effects', {[effect]: level(effects[effect]) > 0 ? 0 : 1});
    else if (button.id === 'resetRest') api.resetRest();
    else if (button.id === 'resumeLive') resume();
  };
  return {
    api, sync, resume,
    get active() { return active },
    get frozen() { return frozen },
    animate() { freeze(false) },
    show(ch) {
      dock.hidden = !/^(pack-)?alya-astra$/.test(ch.id);
      for (const button of buttons('[data-gesture]')) {
        const name = button.dataset.gesture;
        button.disabled = needsArm(name) && !rig.poses[name];
      }
      sync();
    },
  };
}
