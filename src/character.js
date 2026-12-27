/* Loads characters/<id>/character.json and its pictures, and hands the rig exactly what it needs. */
const cache = new Map;
export const image = src => cache.get(src) || cache.set(src, new Promise((ok, no) => { const i = new Image; i.onload = () => i.decode().then(() => ok(i), () => ok(i)); i.onerror = () => { cache.delete(src); no(new Error('Cannot load ' + src)) }; i.src = src })).get(src);
export async function character(id, root = 'characters/') { const r = await fetch(root + id + '/character.json'); if (!r.ok) throw new Error('No character: ' + id); return {...await r.json(), dir: root + id + '/'} }
/* One look = shared head + that look's body. onProgress(0..1) */
export async function look(ch, lookId, onProgress, loadImage = image) {
  const lk = ch.looks.find(l => l.id === lookId) || ch.looks[0], h = ch.head, url = p => p.startsWith('blob:') || p.startsWith('data:') ? p : ch.dir + p;
  const behind = l => /^(tail|wing|long)$/.test(l.base) && !l.front, layers = [...lk.layers.filter(behind), ...h.back, ...lk.layers.filter(l => !behind(l)), ...h.front], want = layers.map(l => [l.id, l.src]).concat(Object.entries(h.lids), lk.F ? [['map', lk.F.map.file]] : []);
  const images = {}; let n = 0; await Promise.all(want.map(async ([k, p]) => { images[k] = await loadImage(url(p)); onProgress?.(++n / want.length) }));
  return {id: lk.id, data: {...h, layers, F: lk.F}, images};
}
