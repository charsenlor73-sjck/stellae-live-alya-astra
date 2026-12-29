/* Stellae Live · soft: draws the rig without a graphics card.
   Browsers switch WebGL off when the graphics process has crashed a few times, when hardware acceleration is off, or in some embedded views.
   This object answers the few WebGL calls rig.js makes and fills the triangles on the CPU, at a resolution the computer can keep up with. */
const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1, MIN = 9e4, MAX = 9e5, BUDGET = 15, known = new WeakMap;
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) };

/* one size of a texture, made when it is first needed: 1/2^L of the picture, premultiplied */
function level(t, L) {
  if (t.lv[L]) return t.lv[L];
  const s = t.src, w0 = s.naturalWidth || s.width, h0 = s.naturalHeight || s.height; let w = w0, h = h0, from = s;
  for (let i = 0; i < Math.max(1, L); i++) { // halve step by step: smooth, no shimmer
    if (L) { w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2)) }
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, w, h); from = c;
  }
  const D = from.getContext('2d').getImageData(0, 0, w, h).data, d = new Uint32Array(w * h);
  for (let i = 0, k = 0; i < d.length; i++, k += 4) { const a = D[k + 3]; if (a) d[i] = ((a << 24) | ((D[k + 2] * a + 127) / 255 << 16) | ((D[k + 1] * a + 127) / 255 << 8) | (D[k] * a + 127) / 255) >>> 0 }
  return t.lv[L] = {d, w, h};
}

export function softGL(cv) {
  if (known.has(cv)) return known.get(cv);
  const out = cv.getContext('2d'); if (!out || !LE) return null;
  const buf = document.createElement('canvas'), bg = buf.getContext('2d'), U = {}; let W = 0, H = 0, img, px, prog, tex, vb, ib, lines = [], area = 42e4, t0 = 0, slow = 0, n = 0;

  function fit() { // pick the inner resolution, and move it only when it is clearly too slow or too fast
    if (!gl.fixed && ++n % 24 === 0) { if (slow > BUDGET * 1.25) area = Math.max(MIN, area * Math.max(.5, BUDGET / slow)); else if (slow < BUDGET * .55) area = Math.min(MAX, area * 1.3) }
    const k = gl.fixed ? 1 : Math.min(1, Math.sqrt(area / (cv.width * cv.height))), w = Math.max(1, Math.round(cv.width * k)), h = Math.max(1, Math.round(cv.height * k));
    if (w !== W || h !== H) { W = buf.width = w; H = buf.height = h; img = bg.createImageData(W, H); px = new Uint32Array(img.data.buffer) }
  }

  function fill(count) {
    const m = U.m, V = vb, I = ib, tw0 = tex.src.naturalWidth || tex.src.width, th0 = tex.src.naturalHeight || tex.src.height, X = i => (V[i] * m[0] + m[2] + 1) * W / 2, Y = i => (1 - V[i + 1] * m[1] - m[3]) * H / 2;
    let as = 0, at = 0; for (let q = 0; q < count; q += 3) { const a = I[q] * 4, b = I[q + 1] * 4, c = I[q + 2] * 4; as += Math.abs((X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a))); at += Math.abs((V[b + 2] - V[a + 2]) * (V[c + 3] - V[a + 3]) - (V[c + 2] - V[a + 2]) * (V[b + 3] - V[a + 3])) }
    if (!as || !at) return;
    const {d: T, w: tw, h: th} = level(tex, Math.max(0, Math.min(6, Math.floor(Math.log2(Math.sqrt(at * tw0 * th0 / as)) + .35)))), mx = tw - 1, my = th - 1, o = Math.round(Math.min(1, U.o) * 256), sd = U.sd, shade = sd[2] !== 0; let S;
    if (shade) { S = new Uint16Array(256 * 3); const st = U.st, a = Math.abs(sd[2]), sg = Math.sign(sd[2]); for (let i = 0; i < 256; i++) { const q = (sd[0] + i / 255 * sd[1]) * sg, f = sm(.05, 1, q) * a, hi = 1 + sd[3] * a * sm(.1, .9, -q); for (let c = 0; c < 3; c++) S[i * 3 + c] = Math.round((1 + (st[c] - 1) * f) * hi * 256) } }
    const plain = !shade && o === 256 && !U.noseFade;
    for (let q = 0; q < count; q += 3) {
      const a = I[q] * 4, b = I[q + 1] * 4, c = I[q + 2] * 4, x0 = X(a), y0 = Y(a), x1 = X(b), y1 = Y(b), x2 = X(c), y2 = Y(c), det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (det > -1e-6 && det < 1e-6) continue;
      const u0 = V[a + 2] * tw - .5, v0 = V[a + 3] * th - .5, u1 = V[b + 2] * tw - .5 - u0, v1 = V[b + 3] * th - .5 - v0, u2 = V[c + 2] * tw - .5 - u0, v2 = V[c + 3] * th - .5 - v0;
      const ux = (u1 * (y2 - y0) - u2 * (y1 - y0)) / det, uy = (u2 * (x1 - x0) - u1 * (x2 - x0)) / det, vx = (v1 * (y2 - y0) - v2 * (y1 - y0)) / det, vy = (v2 * (x1 - x0) - v1 * (x2 - x0)) / det;
      const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - .5)), end = Math.min(H, Math.ceil(Math.max(y0, y1, y2) - .5));
      for (let y = top; y < end; y++) {
        const Yc = y + .5; let l = 1e9, r = -1e9, e; // where this row enters and leaves the triangle; shared edges give the same number on both sides
        if ((y0 <= Yc) !== (y1 <= Yc)) { e = y0 < y1 ? x0 + (Yc - y0) * (x1 - x0) / (y1 - y0) : x1 + (Yc - y1) * (x0 - x1) / (y0 - y1); if (e < l) l = e; if (e > r) r = e }
        if ((y1 <= Yc) !== (y2 <= Yc)) { e = y1 < y2 ? x1 + (Yc - y1) * (x2 - x1) / (y2 - y1) : x2 + (Yc - y2) * (x1 - x2) / (y1 - y2); if (e < l) l = e; if (e > r) r = e }
        if ((y2 <= Yc) !== (y0 <= Yc)) { e = y2 < y0 ? x2 + (Yc - y2) * (x0 - x2) / (y0 - y2) : x0 + (Yc - y0) * (x2 - x0) / (y2 - y0); if (e < l) l = e; if (e > r) r = e }
        const xs = Math.max(0, Math.ceil(l - .5)), xe = Math.min(W, Math.ceil(r - .5)); if (xs >= xe) continue;
        let u = (u0 + (xs + .5 - x0) * ux + (Yc - y0) * uy) * 65536 | 0, v = (v0 + (xs + .5 - x0) * vx + (Yc - y0) * vy) * 65536 | 0; const du = ux * 65536 | 0, dv = vx * 65536 | 0;
        for (let i = y * W + xs, z = y * W + xe; i < z; i++, u += du, v += dv) {
          let tx = u >> 16, ty = v >> 16, fx = u >> 12 & 15, fy = v >> 12 & 15; if (tx < 0) { tx = 0; fx = 0 } else if (tx >= mx) { tx = mx; fx = 0 } if (ty < 0) { ty = 0; fy = 0 } else if (ty >= my) { ty = my; fy = 0 }
          const p = ty * tw + tx, dx = fx ? 1 : 0, dy = fy ? tw : 0, A = T[p], B = T[p + dx], C = T[p + dy], D = T[p + dx + dy]; let s;
          if (A === B && A === C && A === D) { if (!A) continue; s = A }
          else { const w3 = fx * fy, w1 = fx * 16 - w3, w2 = fy * 16 - w3, w0 = 256 - fx * 16 - fy * 16 + w3; s = ((((A & 0xff00ff) * w0 + (B & 0xff00ff) * w1 + (C & 0xff00ff) * w2 + (D & 0xff00ff) * w3) >>> 8 & 0xff00ff) | ((A >>> 8 & 0xff00ff) * w0 + (B >>> 8 & 0xff00ff) * w1 + (C >>> 8 & 0xff00ff) * w2 + (D >>> 8 & 0xff00ff) * w3 & 0xff00ff00)) >>> 0 }
          let al = s >>> 24; if (!al) continue;
          if (!plain) {
            if (shade) { const k = (tx * 255 / mx | 0) * 3; let R = (s & 255) * S[k] >> 8, G = (s >> 8 & 255) * S[k + 1] >> 8, Q = (s >> 16 & 255) * S[k + 2] >> 8; if (R > al) R = al; if (G > al) G = al; if (Q > al) Q = al; s = (al << 24 | Q << 16 | G << 8 | R) >>> 0 }
            const opacity = U.noseFade ? Math.round(o * (1 - U.noseFade * (1 - sm(.61, .70, (v / 65536 + .5) / th)))) : o;
            if (opacity < 256) { s = (((s & 0xff00ff) * opacity >>> 8 & 0xff00ff) | ((s >>> 8 & 0xff00ff) * opacity & 0xff00ff00)) >>> 0; al = s >>> 24 }
          }
          if (al === 255) px[i] = s; else { const g = px[i], k = 256 - al - (al >> 7); px[i] = s + (((g & 0xff00ff) * k >>> 8 & 0xff00ff) | ((g >>> 8 & 0xff00ff) * k & 0xff00ff00)) }
        }
      }
    }
  }

  const gl = {
    soft: true, VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, TRIANGLES: 4, LINES: 1, ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2,
    createShader: () => ({}), shaderSource(s, x) { s.x = x }, getShaderParameter: () => true, createProgram: () => ({}), attachShader(p, s) { if (/sampler2D/.test(s.x)) p.tex = true }, useProgram(p) { prog = p },
    getUniformLocation: (p, k) => k, getAttribLocation: () => 0, uniform1f(k, a) { U[k] = a }, uniform2f(k, a, b) { U[k] = [a, b] }, uniform3f(k, a, b, c) { U[k] = [a, b, c] }, uniform4f(k, a, b, c, d) { U[k] = [a, b, c, d] }, uniform4fv(k, a) { U[k] = a },
    createTexture: () => ({lv: []}), bindTexture(_, t) { tex = t }, texImage2D(...a) { tex.src = a[5]; tex.lv = [] }, deleteTexture(t) { t.lv = []; t.src = null }, getExtension: () => null,
    createBuffer: () => ({}), bindBuffer(k, b) { if (k === 1) { gl.a = b; vb = b?.d } else { gl.e = b; ib = b?.d } }, bufferData(k, d) { if (k === 1) vb = gl.a.d = d; else ib = gl.e.d = d }, deleteBuffer() { },
    clear() { t0 = performance.now(); fit(); px.fill(0); lines = [] },
    drawElements(mode, count) { if (prog.tex) fill(count); else lines.push([ib, vb, count, U.k, U.m]) },
    present() {
      const D = img.data; for (let i = 0; i < px.length; i++) { const a = px[i] >>> 24; if (a && a < 255) { const k = i * 4, f = 255 / a; D[k] = D[k] * f; D[k + 1] = D[k + 1] * f; D[k + 2] = D[k + 2] * f } }
      const w = cv.width, h = cv.height; if (W === w && H === h) out.putImageData(img, 0, 0); else { bg.putImageData(img, 0, 0); out.clearRect(0, 0, w, h); out.drawImage(buf, 0, 0, w, h) }
      for (const [I, V, c, k, m] of lines) { const a = k[3]; out.strokeStyle = `rgba(${k[0] / a * 255 | 0},${k[1] / a * 255 | 0},${k[2] / a * 255 | 0},${a})`; out.lineWidth = 1; out.beginPath(); for (let i = 0; i < c; i += 2) for (let j = 0; j < 2; j++) { const q = I[i + j] * 4; out[j ? 'lineTo' : 'moveTo']((V[q] * m[0] + m[2] + 1) * w / 2, (1 - V[q + 1] * m[1] - m[3]) * h / 2) } out.stroke() }
      const t = performance.now() - t0; slow = slow ? slow * .9 + t * .1 : t; gl.info = {ms: +slow.toFixed(1), w: W, h: H};
    }
  };
  for (const k of ['compileShader', 'linkProgram', 'pixelStorei', 'texParameteri', 'texParameterf', 'generateMipmap', 'enable', 'blendFunc', 'viewport', 'clearColor', 'enableVertexAttribArray', 'vertexAttribPointer']) gl[k] = () => { };
  known.set(cv, gl); return gl;
}
