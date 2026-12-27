/* Optional offline contact sheets for hosts that cannot open a loopback socket.
   Install @napi-rs/canvas locally to use the same CPU rasterizer as the player. */
import {createRequire} from 'node:module';
import {Rig} from '../src/rig.js';
import {look} from '../src/character.js';

export async function canvasRig(dir, character, lookId, width = 520, height = 640) {
  const {createCanvas, loadImage} = createRequire(import.meta.url)('@napi-rs/canvas');
  globalThis.document = {createElement: () => createCanvas(1, 1)};
  const {data, images} = await look({...character, dir}, lookId, null, loadImage);
  const canvas = createCanvas(width, height);
  const getContext = canvas.getContext.bind(canvas);
  canvas.getContext = (type, options) => type === '2d' ? getContext(type, options) : null;
  const rig = new Rig(canvas, data, images);
  rig.shot('face', {cut:true});
  return rig;
}
