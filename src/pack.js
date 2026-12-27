/* Character packs (.stellae.zip): one character folder in a plain zip. Export writes one, import plays one straight from memory. */
const T = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c } return t })(), crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 };
export function zip(files) {
  const out = [], dir = []; let at = 0; const enc = new TextEncoder;
  for (const [name, data] of files) {
    const n = enc.encode(name), h = new DataView(new ArrayBuffer(30)), c = crc(data); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x5b97, true); h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    out.push(new Uint8Array(h.buffer), n, data); const d = new DataView(new ArrayBuffer(46)); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 0x5b97, true); d.setUint32(16, c, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, at, true); dir.push(new Uint8Array(d.buffer), n); at += 30 + n.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true); return new Blob([...out, ...dir, new Uint8Array(e.buffer)], {type: 'application/zip'});
}
export async function unzip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer), F = new Map; let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip file');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true); if (n > 400) throw new Error('too many files'); let total = 0;
  for (let i = 0; i < n; i++) {
    const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); if (name.endsWith('/') || name.startsWith('__MACOSX')) continue;
    if ((total += us) > 8e7) throw new Error('pack is too large'); const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + cs); if (m !== 0 && m !== 8) throw new Error('unsupported zip'); F.set(name, m ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw);
  }
  return F;
}
const files = ch => [...new Set([...ch.head.back, ...ch.head.front, ...ch.looks.flatMap(l => l.layers)].map(l => l.src).concat(Object.values(ch.head.lids), ch.looks.filter(l => l.F).map(l => l.F.map.file)))];
// Keep the on-disk names separate from the temporary blob URLs used by the player.
// Re-exporting a dropped pack must not bake in the UI's "pack-" prefix or avatar.
const manifests = new WeakMap();
export async function exportPack(ch) {
  const {dir, ...local} = ch, manifest = manifests.get(ch) ?? local;
  const names = files(manifest), sources = files(ch);
  const data = await Promise.all(sources.map(async f =>
    new Uint8Array(await (await fetch(/^(blob|data):/.test(f) ? f : dir + f)).arrayBuffer())));
  return zip([['character.json', new TextEncoder().encode(JSON.stringify(manifest))],
    ...names.map((name, i) => [name, data[i]])]);
}
/* Text from a pack is only ever shown as text and pictures are only ever decoded as pictures. */
export async function importPack(blob) {
  const F = await unzip(blob), k = [...F.keys()].find(n => /(^|\/)character\.json$/.test(n)); if (!k) throw new Error('character.json is missing'); const root = k.slice(0, -14), ch = JSON.parse(new TextDecoder().decode(F.get(k))); if (!String(ch.format).startsWith('stellae-character/') || !ch.head || !ch.looks?.length) throw new Error('not a Stellae Live character');
  const manifest = structuredClone(ch);
  const U = Object.create(null), url = f => U[f] ||= (() => { const d = F.get(root + f); if (!d) throw new Error('missing picture: ' + f); return URL.createObjectURL(new Blob([d], {type: f.endsWith('.png') ? 'image/png' : 'image/webp'})) })();
  for (const l of [...ch.head.back, ...ch.head.front, ...ch.looks.flatMap(l => l.layers)]) l.src = url(l.src); for (const s in ch.head.lids) ch.head.lids[s] = url(ch.head.lids[s]); for (const l of ch.looks) if (l.F) l.F.map.file = url(l.F.map.file);
  const both = (o, d) => ({en: String(o?.en || o?.zh || d), zh: String(o?.zh || o?.en || d)});
  const guest = {...ch, id: 'pack-' + String(ch.id).replace(/[^\w-]/g, ''), name: both(ch.name, 'Guest'), tagline: both(ch.tagline, ''), credit: both(ch.credit, ''), persona: both(ch.persona, 'You are a friendly character.'), greeting: both(ch.greeting, '[smile 0.7 wave] Hi!'), color: /^#[0-9a-f]{6}$/i.test(ch.color) ? ch.color : '#8f7bff', dir: '', pack: true};
  manifests.set(guest, manifest);
  return guest;
}
