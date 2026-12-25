"""Finds the eyes, jaw, brows, nose and mouth on the drawings, so nobody has to place 150 points by hand.
   python -I tools/measure.py work/<id>            writes work/<id>/recipe.json and check_face.png / check_body.png
Look at the two check pictures. If a line is off, put the right numbers into work/<id>/fix.json (same keys as recipe.json) and run again.
How it works: an average anime face (tools/face.json) is stretched until its lines sit on the lines of the drawing."""
import cv2, json, os, sys, numpy as np
from scipy import ndimage as ndi, optimize
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from build_head import rd, key, align, lum, blur, W, H; import trace as tr
CURVES = ['UL', 'LL', 'UR', 'LR']; smp = lambda I, x, y: ndi.map_coordinates(I, [np.atleast_1d(y), np.atleast_1d(x)], order=1, mode='nearest')
def along(P, n):   # n points evenly spaced along a line
    P = np.array(P, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.linspace(0, d[-1], n); return np.c_[np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1])]
def eye_frame(U, L): a = np.r_[U, L]; x0, x1 = a[:, 0].min(), a[:, 0].max(); y0, y1 = a[:, 1].min(), a[:, 1].max(); return np.array([(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2])
norm = lambda P, f: (np.array(P, float) - f[:2]) / f[2:]; back = lambda P, f: np.array(P, float) * f[2:] + f[:2]
def template(recipes):
    """average several measured faces into one, every part relative to the eye or to the eye-chin triangle"""
    T = []
    for c in recipes:
        t = {}; fr = []
        for s, (u, l) in enumerate((('UL', 'LL'), ('UR', 'LR'))):
            U, L = along(c[u], 24), along(c[l], 24); f = eye_frame(U, L); fr.append(f); t[u], t[l] = norm(U, f), norm(L, f); ix = np.array(c['iris'][s]); t['iris' + str(s)] = np.r_[(ix[:2] - f[:2]) / f[2:], ix[2:] / f[2:]]; t['low' + str(s)] = norm(along(c['lashLow'][s], 8), f)
            for k in ('eyebox', 'brow', 'crease', 'laugh'): t[k + str(s)] = norm(np.array(c[k][s]).reshape(2, 2), f)
        J = np.array(c['jaw'], float); lo = J[J[:, 1] > c['jawTop']]; ch = lo[lo[:, 1].argmax()]; m = (fr[0][:2] + fr[1][:2]) / 2; F = np.array([m[0], m[1], fr[1][0] - fr[0][0], ch[1] - m[1]]); t['face'] = F; t['eye'] = np.array([[(f[0] - F[0]) / F[2], (f[1] - F[1]) / F[3], f[2] / F[2], f[3] / F[3]] for f in fr])
        r = lo[lo[:, 1].argsort()]; side = [r[r[:, 0] > ch[0]], r[r[:, 0] <= ch[0]]]; t['jawR'] = norm(along(np.r_[side[0], [ch]], 24), F); t['jawL'] = norm(along(np.r_[side[1][:-1] if len(side[1]) and side[1][-1][1] == ch[1] else side[1], [ch]], 24), F)
        for k in ('nose', 'mouthbox', 'faceBox'): t[k] = norm(np.array(c[k]).reshape(2, 2), F)
        for k in ('sideL', 'sideR'): t[k] = norm(along([p for p in c[k]], 24), F)
        t['ears'] = np.array([(v - F[1]) / F[3] for v in c['ears'] + [c['jawTop']]]); T.append(t)
    return {k: np.mean([t[k] for t in T], 0) for k in T[0]}
def measure(bust, face, front, T, log=lambda *a: None):
    E, cc, _ = align(bust, face, np.uint8(np.hypot(*(np.mgrid[0:H, 0:W] - np.array([500, 637])[:, None, None])) < 260) * 255); l = lum(E); a = key(E)[1]; L1 = blur(l, 1.2)
    F0 = T['face'].copy(); skin = np.median(E[int(F0[1] + 60):int(F0[1] + 90), int(F0[0] - 90):int(F0[0] + 90)].reshape(-1, 3), 0); D0 = np.abs(E - blur(np.where((np.abs(E - skin).max(2) < 40)[..., None], E, skin), 30)).max(2); D, D1 = blur(D0, 1.5), blur(D0, 1.0); L2 = blur(lum(E * a[..., None] + skin * (1 - a[..., None])), 1.8)
    # 1. the two irises: dark discs with something lighter left, right and below
    ang = np.linspace(0, 2 * np.pi, 40, endpoint=False); rr = np.array([.25, .55, .85]); dx = np.r_[[0], np.outer(rr, np.cos(ang)).ravel()]; dy = np.r_[[0], np.outer(rr, np.sin(ang)).ravel()]; keep = dy > -.35; dx, dy = dx[keep], dy[keep]
    def disc(p): x, y, r = p; ox = np.array([-1.18, -1.3, 1.18, 1.3, -.5, 0, .5]); oy = np.array([.15, .15, .15, .15, 1.2, 1.25, 1.2]); return smp(D, x + dx * r, y + dy * r * 1.06).mean() - smp(D, x + ox * r, y + oy * r * 1.06).mean()
    best = []
    for s in (-1, 1):
        X0 = F0[0] + s * F0[2] / 2; c = max(((disc((x, y, r)), x, y, r) for x in np.arange(X0 - 34, X0 + 35, 4) for y in np.arange(F0[1] - 54, F0[1] + 55, 4) for r in (23, 27, 31)), key=lambda v: v[0]); q = optimize.minimize(lambda p: -disc(p), c[1:], method='Nelder-Mead', options=dict(xatol=.2, fatol=.05)).x; best.append(q)
    log('iris', np.round(best, 1).tolist()); mid = (best[0][:2] + best[1][:2]) / 2; gap = best[1][0] - best[0][0]
    # 2. eyelids: stretch the average eye until dark lash sits above the upper line and the lower line sits on the edge of the eye
    out = {}; fr = []; edge = blur(np.abs(ndi.sobel(L1, 0)) + np.abs(ndi.sobel(L1, 1)), 1)
    for s, (u, lo) in enumerate((('UL', 'LL'), ('UR', 'LR'))):
        ir = best[s]; f0 = np.array([ir[0] - T['iris' + str(s)][0] * T['eye'][s][2] * gap, ir[1] - T['iris' + str(s)][1] * T['eye'][s][3] * F0[3], T['eye'][s][2] * gap, T['eye'][s][3] * F0[3]])
        def cost(p, f0=f0, u=u, lo=lo):
            f = f0 + np.array([p[0], p[1], p[2], p[3]]) * 1.0; U, Q = back(T[u], f), back(T[lo], f); U = U + np.c_[np.zeros(24), p[4] * T[u][:, 0]]; Q = Q + np.c_[np.zeros(24), p[4] * T[lo][:, 0]]
            g = smp(L1, U[:, 0], U[:, 1] + 3) - smp(L1, U[:, 0], U[:, 1] - 3); w = np.r_[np.ones(24)]; e = np.clip(smp(D1, Q[3:-3, 0], Q[3:-3, 1] - 3.5), 0, 34) - np.clip(smp(D1, Q[3:-3, 0], Q[3:-3, 1] + 4), 0, 34) * 1.2; return -(np.clip(g, -20, 110) * w).mean() - 1.6 * e.mean() + .06 * ((np.array(p) / np.array([20, 12, 12 if p[2] > 0 else 5, 10, 8])) ** 2).sum() * 12
        r = min((optimize.minimize(cost, [x, y, 0, h, 0], method='Nelder-Mead', options=dict(maxiter=900, xatol=.1, fatol=.02)) for x in (-6, 0, 6) for y in (-8, 0, 8) for h in (-3, 2)), key=lambda r: r.fun); p = r.x; f = f0 + p[:4]; sh = lambda P, k: back(P, f) + np.c_[np.zeros(len(P)), p[4] * np.array(P)[:, 0]]; U, Q = sh(T[u], 0), sh(T[lo], 0)
        for P, sgn in ((U, 1), (Q, 0)):   # small personal corrections, kept smooth
            d = np.arange(-5, 5.01, .5); N = np.gradient(P, axis=0); N = np.c_[-N[:, 1], N[:, 0]] / np.hypot(*N.T)[:, None]; inw = np.where(N[:, 1:] > 0, 1, -1); G = lambda I, k: smp(I, (P[:, 0:1] + N[:, 0:1] * (d + k)).ravel(), (P[:, 1:] + N[:, 1:] * (d + k)).ravel()).reshape(len(P), -1); v = (G(L1, 2) - G(L1, -2) if sgn else (np.clip(G(D1, -3 * inw), 0, 34) - np.clip(G(D1, 3 * inw), 0, 34) * 1.2) * 1.2) - np.abs(d) * 2.4; o = ndi.gaussian_filter1d(ndi.median_filter(d[v.argmax(1)], 7), 2); o[[0, -1]] = 0; P += N * o[:, None]
        Q[:, 1] -= 4 * np.sin(np.linspace(0, np.pi, len(Q))) ** .5   # the drawn lower lash line belongs to the skin, not to the eye
        inner = 1 if s == 0 else 0; t = np.linspace(0, 1, 24) if inner else np.linspace(1, 0, 24); grow = (f0[2] + p[2]) * .11 * np.clip((t - .45) / .55, 0, 1) ** 1.5   # the soft inner corner has no dark line to hold on to
        for P in (U, Q): P[:, 0] += grow * (1 if inner else -1)
        U[:, 1] += grow * .35
        Q[0], Q[-1] = U[0], U[-1]; out[u], out[lo] = U, Q; f = eye_frame(U, Q); fr.append(f)
        out.setdefault('lashLow', []).append(back(T['low' + str(s)], f)); out.setdefault('iris', []).append([ir[0], ir[1], *(T['iris' + str(s)][2:] * f[2:])])
        for k, m in (('eyebox', 0), ('brow', 9), ('crease', 0), ('laugh', 0)): out.setdefault(k, []).append(back(T[k + str(s)], f).ravel() + np.array([-m, -m * .4, m, m * .3]))
        # iris: refine the ellipse on its own rim
        def rim(p):
            t = np.linspace(-.08 * np.pi, 1.08 * np.pi, 48); ok = np.clip((back(T[lo], f)[:, 1].max() + 2 - (p[1] + np.sin(t) * p[3])) / 4, 0, 1) + .05; g = lambda k: smp(L1, p[0] + np.cos(t) * (p[2] + k), p[1] + np.sin(t) * (p[3] + k)); return -(np.clip(g(2.5) - g(-2.5), -10, 90) * ok).sum() / ok.sum() + 9 * ((p[3] / p[2] - 1.06) / .1) ** 2 + 3 * ((p[2] - T['iris' + str(s)][2] * f[2]) / 3) ** 2
        q = min((optimize.minimize(rim, [ir[0] + x, ir[1] + y, r_, r_ * 1.06], method='Nelder-Mead', options=dict(xatol=.1, fatol=.02)) for r_ in (24, 27, 30) for x in (-4, 0, 4) for y in (-6, 0, 6)), key=lambda r: r.fun).x; out['iris'][s] = q if np.hypot(*(q[:2] - ir[:2])) < 14 else out['iris'][s]
    # 3. jaw: stretch the average jaw onto the drawn line (darker than both sides)
    m = (fr[0][:2] + fr[1][:2]) / 2; f0 = np.array([m[0], m[1], fr[1][0] - fr[0][0], F0[3]]); JJ = np.r_[T['jawR'], T['jawL'][::-1]]
    def jl(p): f = f0 + np.array([p[0], 0, p[1], p[2]]); q = JJ.copy(); q[:, 0] *= 1 + p[3] * .01 * (1 - np.clip(q[:, 1], 0, 1)); return back(q, f)
    def jc(p): P = jl(p); P = P[P[:, 1] > f0[1] + 20]; N = np.gradient(P, axis=0); N = np.c_[-N[:, 1], N[:, 0]] / np.maximum(np.hypot(*N.T), 1e-3)[:, None]; v = smp(L2, *P.T) - (smp(L2, *(P + N * 6).T) + smp(L2, *(P - N * 6).T)) / 2; return np.clip(v, -40, 20).mean() + .02 * (np.array(p) ** 2 / np.array([12, 16, 26, 14]) ** 2).sum()
    r = min((optimize.minimize(jc, [0, w, h, 0], method='Nelder-Mead', options=dict(maxiter=900, xatol=.1, fatol=.005)) for w in (-10, 0, 10) for h in (-24, -12, 0, 12, 24)), key=lambda r: r.fun); P = jl(r.x); P = np.delete(P, len(P) // 2, 0); N = np.gradient(P, axis=0); N = np.c_[-N[:, 1], N[:, 0]] / np.maximum(np.hypot(*N.T), 1e-3)[:, None]; d = np.arange(-7, 7.01, .5); G = lambda k: smp(L2, (P[:, 0:1] + N[:, 0:1] * (d + k)).ravel(), (P[:, 1:] + N[:, 1:] * (d + k)).ravel()).reshape(len(P), -1); v = G(0) - (G(6) + G(-6)) / 2 + np.abs(d) * 1.2; o = ndi.gaussian_filter1d(ndi.median_filter(np.where(P[:, 1] > f0[1] + 12, d[v.argmin(1)], 0), 13), 3.5); P = P + N * o[:, None]; n = len(P) // 2; ch = P[:, 1].max(); F = np.array([m[0], m[1], f0[2], ch - m[1]]); log('jaw', round(float(r.fun), 2), np.round(r.x, 1).tolist())
    e0, e1, jt = T['ears'] * F[3] + F[1]; x0, x1 = P[:, 0].min(), P[:, 0].max(); top = P[:, 1].min(); out['jawTop'] = float(jt); half = len(P) // 2; keep = sorted({*range(0, half, 3), *range(len(P) - 1, half, -3), int(P[:, 1].argmax())}); out['jaw'] = np.r_[[[x0 - 45, 90], [x1 + 45, 90], [x1 + 45, top - 6]], P[keep], [[x0 - 45, top - 6]]]; out['ears'] = [e0, e1]
    for k in ('nose', 'mouthbox', 'faceBox'): out[k] = back(T[k], F).ravel()
    for k in ('sideL', 'sideR'): q = back(T[k], F); q[:, 0] = np.where(T[k][:, 0] < T['face'][0] * 0 - 2.4, -20, np.where(T[k][:, 0] > 2.4, 1280, q[:, 0])); out[k] = q
    # 4. colours
    yy = int(ch) + 14; z = E[yy:yy + 30, int(m[0]) - 50:int(m[0]) + 50].reshape(-1, 3); z = z[key(E)[1][yy:yy + 30, int(m[0]) - 50:int(m[0]) + 50].ravel() > .99]; z = np.median(z, 0) if len(z) > 200 else skin * .9; NS = np.clip(skin + (z - skin) * min(3.0, 70 / max(8., float((skin - z).max()))), 60, 250); on = np.concatenate([np.clip(P[P[:, 1] > m[1] + 40].round().astype(int), 0, W - 1)]); jcoll = np.array([E[max(0, y - 3):y + 4, max(0, x - 3):x + 4].reshape(-1, 3)[l[max(0, y - 3):y + 4, max(0, x - 3):x + 4].argmin()] for x, y in on]); out['jawline'] = [np.median(jcoll, 0) * .95, 1.3]; hi = np.median(E[(a > .99) & (l > np.percentile(l[(a > .99)], 60))], 0); out['shade'] = [NS, .5]
    Z = np.zeros((H, W), np.uint8); [cv2.fillPoly(Z, [np.int32(np.r_[out[u], out[v][::-1]])], 1) for u, v in (('UL', 'LL'), ('UR', 'LR'))]; g = np.hypot((np.arange(W) - 0)[None], 0) * 0; ii = np.zeros((H, W), bool)
    for x, y, rx, ry in out['iris']: ii |= ((np.arange(W)[None] - x) / (rx * 1.12)) ** 2 + ((np.arange(H)[:, None] - y) / (ry * 1.12)) ** 2 < 1
    w = (ndi.binary_erosion(Z > 0, iterations=3)) & ~ii & (l > 120); q = E[w] if w.sum() > 60 else np.array([[244, 238, 238]]); ql = q @ np.array([.3, .59, .11]); out['white'] = [np.maximum(np.median(q[ql >= np.percentile(ql, 70)], 0), 238), np.clip(np.median(q[ql <= np.percentile(ql, 20)], 0), 165, 225), 14, 17]; out['blush'] = np.clip(np.array([250, 126, 110]) + (skin - [254, 230, 222]) * [0, 1, 2.2], 90, 252); out['off'] = [637 - m[0], 534 - (m[1] + ch) / 2]; out['lashJoin'] = [8, 16]; return out, E
def body_guess(full, noarm):
    """waist, hips and a rough outline of the legs, taken from an average figure and the outline of the drawing"""
    a = key(full)[1] > .5; b = key(noarm)[1] > .5; ys = np.where(b.any(1))[0]; y0, y1 = ys.min(), ys.max(); h = y1 - y0; w = np.array([b[y].sum() for y in range(b.shape[0])]); g = ndi.gaussian_filter1d(w.astype(float), 4); lo, hi = int(y0 + h * .20), int(y0 + h * .34); waist = lo + int(g[lo:hi].argmin()); cx = float(np.median(np.where(b[waist])[0])); hip = int(waist + h * .10)
    q = lambda P: [[int(cx + x * h), int(y0 + y * h)] for x, y in P]; return dict(waistPx=int(waist), hipPx=hip, legs=[q([(-.098, .52), (-.01, .52), (-.02, .66), (-.045, .85), (-.05, 1.0), (-.13, 1.0), (-.115, .82), (-.11, .64)]), q([(.012, .52), (.098, .52), (.1, .66), (.105, .85), (.125, 1.0), (.045, 1.0), (.04, .82), (.02, .64)])])
def legs_from(bare, waist, b):
    "follows both legs from the soles up while each one stands alone, then goes straight on to the hip"
    a = key(bare)[1] > .5; ys = np.where(a.any(1))[0]; y1 = int(ys.max()); h = y1 - int(ys.min()); cx = float(np.median(np.where(a[waist])[0])); runs = lambda y: [(int(p), int(q)) for p, q in zip(*(lambda e: (e[::2], e[1::2]))(np.flatnonzero(np.diff(np.r_[0, a[y].astype(int), 0])))) if q - p > h * .015]
    out = []
    for s in (-1, 1):
        got = []; last = None
        for y in range(y1 - int(h * .035), int(waist + h * .2), -6):
            r = [v for v in runs(y) if ((v[0] + v[1]) / 2 - cx) * s > 0 or v[0] < cx < v[1]]
            if last is None: r = [v for v in r if v[1] - v[0] < h * .12]; r = min(r, key=lambda v: abs(abs((v[0] + v[1]) / 2 - cx) - h * .08), default=None)
            else: r = min(r, key=lambda v: abs(v[0] - last[0]) + abs(v[1] - last[1]), default=None); r = r if r and abs(r[0] - last[0]) < h * .02 and abs(r[1] - last[1]) < h * .02 and r[1] - r[0] < h * .11 else None
            if r is None:
                if last is None: continue
                break
            got.append((y, *r)); last = r
        if len(got) * 6 < h * .12: return None
        y, l, r = got[-1]; top = min(int(waist + h * .27), y - 8); lo, hi = sorted((cx + s * h * .008, cx + s * h * .1)); g = got[::4] + [got[-1]]; L = [(l, y) for y, l, r in g] + [(lo, top)]; R = [(r, y) for y, l, r in g] + [(hi, top)]; pad = h * .004; foot = [(got[0][1] - pad, y1 + 3)], [(got[0][2] + pad, y1 + 3)]
        out.append([[int(x - pad), int(y)] for x, y in foot[0] + L] + [[int(x + pad), int(y)] for x, y in (foot[1] + R)[::-1]])
    return out
def rows(o):
    r = lambda v: [r(x) for x in v] if isinstance(v, (list, tuple)) or (isinstance(v, np.ndarray)) else round(float(v), 1); return {k: r(v) for k, v in o.items()}
def grid(I, x0, y0, x1, y1, k, step):
    J = cv2.resize(I[y0:y1, x0:x1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    for x in range((x0 // step + 1) * step, x1, step): cv2.line(J, ((x - x0) * k, 0), ((x - x0) * k, 9), (255, 0, 0), 1); cv2.putText(J, str(x), ((x - x0) * k + 2, 20), 0, .42, (255, 0, 0), 1, cv2.LINE_AA)
    for y in range((y0 // step + 1) * step, y1, step): cv2.line(J, (0, (y - y0) * k), (9, (y - y0) * k), (255, 0, 0), 1); cv2.putText(J, str(y), (11, (y - y0) * k + 4), 0, .42, (255, 0, 0), 1, cv2.LINE_AA)
    return J
def check(d, E, M, c, b, full):
    bgr = lambda I: I.clip(0, 255).astype(np.uint8)[..., ::-1].copy(); f = c['faceBox']; x0, y0, x1, y1 = max(0, int(c['eyebox'][0][0]) - 40), max(0, int(c['brow'][0][1]) - 40), int(c['eyebox'][1][2]) + 40, int(max(p[1] for p in c['jaw'])) + 40; J = grid(bgr(E), x0, y0, x1, y1, 3, 20); t = lambda P: [np.int32(np.round((np.array(P, float) - [x0, y0]) * 3))]; ln = lambda P, col, cl=False: cv2.polylines(J, t(P), cl, col, 1, cv2.LINE_AA)
    for k in CURVES: ln(c[k], (0, 0, 255) if k[0] == 'U' else (200, 0, 200))
    ln(c['jaw'], (0, 90, 255), True); [cv2.ellipse(J, (int((x - x0) * 3), int((y - y0) * 3)), (int(rx * 3), int(ry * 3)), 0, 0, 360, (255, 120, 0), 1, cv2.LINE_AA) for x, y, rx, ry in c['iris']]
    for k in ('eyebox', 'brow', 'crease'): [cv2.rectangle(J, *[tuple(int(v) for v in p) for p in t(np.array(r).reshape(2, 2))[0]], {'eyebox': (120, 120, 120), 'brow': (0, 150, 0), 'crease': (0, 170, 200)}[k], 1) for r in c[k]]
    for k in ('nose', 'mouthbox'): cv2.rectangle(J, *[tuple(int(v) for v in p) for p in t(np.array(c[k]).reshape(2, 2))[0]], (0, 150, 0), 1)
    for P in c['lashLow']: ln(P, (90, 90, 90))
    cv2.imwrite(d + '/check_face.png', J); J = grid(bgr(M), 0, 0, W, H, 1, 50); [cv2.polylines(J, [np.int32(c[k])], True, col, 2, cv2.LINE_AA) for k, col in (('sideL', (0, 0, 255)), ('sideR', (255, 0, 0)))]; cv2.line(J, (300, int(c['topSplit'][0])), (950, int(c['topSplit'][0])), (0, 150, 0), 2); cv2.imwrite(d + '/check_hair.png', J)
    J = grid(bgr(full), 0, 0, full.shape[1], full.shape[0], 1, 50); [cv2.polylines(J, [np.int32(P)], True, (0, 0, 255), 2, cv2.LINE_AA) for P in b['legs']]; [cv2.line(J, (0, y), (full.shape[1], y), col, 2) for y, col in ((b['waistPx'], (255, 0, 0)), (b['hipPx'], (200, 0, 200)))]; cv2.imwrite(d + '/check_body.png', J)
def main():
    d = os.path.abspath(sys.argv[1]); p = json.load(open(d + '/plan.json', encoding='utf-8')); os.chdir(d); T = {k: np.array(v) for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'face.json'))).items()}
    M = rd('bust.png'); face = rd('face.png'); mouth = None; lids = json.load(open('fix.json')).get('head', {}).pop('lids', None) if os.path.exists('fix.json') else None; fc = [500, 637]
    if p.get('head'): cr = json.load(open('bust.json')); fc = [(p['head']['chin'] - cr['y']) * W / cr['side'] - 175, (p['head'].get('x', cr['x'] + cr['side'] / 2) - cr['x']) * W / cr['side']]
    try: E, _, _ = align(M, face, np.uint8(np.hypot(*(np.mgrid[0:H, 0:W] - np.array(fc)[:, None, None])) < 260) * 255); c, _ = tr.recipe(M, E, key(E)[1], rd('laugh.png'), T, print, lids); mouth = c.pop('mouth'); print('read straight off the drawing')
    except Exception as e: print('could not read the face directly (%s); fitting the average face instead' % e); c, E = measure(M, face, None, T, print); c['topSplit'] = [c['UL'][0][1] - 192, c['UL'][0][1] - 164]
    c = rows(c); F = rd('front.png'); a = key(F)[1] > .97; hs = F[a]; solid = lambda q: q[ndi.binary_erosion(key(q)[1] > .97, iterations=6)]; plain = lambda q, pc: np.percentile(q[:, 1] - (q[:, 0] + q[:, 2]) / 2, pc) < 2
    tone = ('lilac' if plain(solid(rd('full.png')), 99.5) else 'lilac-hair') if plain(np.concatenate([solid(F), solid(rd('back.png'))]), 97) else 'hair'   # colours with no green or yellow of their own can lose all green light; blonde hair, gold and green cloth cannot
    raw = lambda f: cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2RGB).astype(np.float32); full = raw('full.png'); b = body_guess(full, raw('body_noarm.png')); b['legs'] = legs_from(raw('bare.png'), b['waistPx'], b) or b['legs']; c.update(backFit=False, noGreen=tone); be = [k for k in ('long', 'wing', 'tail') if p.get('behind', {}).get(k)]
    if 'long' in be: c['backFade'] = [890, 1190]
    b.update(full='full.png', bare='bare.png', bust='bust.png', body='bustbody.png', off=[round(v) for v in c['off']], noGreen=tone, split=dict(body='body_noarm.png', arms='body_arms.png', bust='bust_noarm.png', bustArms='bust_arms.png'), poses=dict(wave=dict(arm='wave_arm.png', side='R'), talk=dict(arm='talk_arm.png', side='L')), behind={k: {'file': k + '.png', 'from': k + '_from.png', 'crop': k + '.json'} for k in be})
    if p.get('wingFront') and 'wing' in be: b['behind']['wing']['front'] = True   # wings that lie over the long hair
    if p.get('armsBehind'): b['armsBehind'] = True
    if p.get('head'):   # its own proportions: the whole head is brought to the height the rig expects, the body is measured against it
        cr = json.load(open('bust.json')); k0 = W / cr['side']; ch = max(q[1] for q in c['jaw']); k = 576 / (ch - np.where((key(rd('back.png'))[1] > .5).sum(1) > 20)[0].min()); oy = round(c['off'][1]); ry = lambda y: (y - cr['y']) * k0 + oy; chin = ch + oy; un = (ry(b['waistPx']) - chin) / 619; c['fit'] = b['fit'] = [round(float(k), 4), round(float(640 - chin * k), 2)]; b.update(unit=round(float(un), 3), chin=round(float(chin), 1), shoulderY=round(float(chin + 160 * un)), armFrom=round(float(chin + 320 * un)))
    if os.path.exists('fix.json'): fx = json.load(open('fix.json')); fx.get('head', {}).pop('lids', None); c.update(fx.get('head', {})); b.update(fx.get('body', {})); print('fix.json applied:', *fx.get('head', {}), *fx.get('body', {}))
    c['off'] = [round(v) for v in c['off']]
    for k in ('faceBox', 'nose', 'mouthbox', 'ears', 'topSplit', 'backFade'): c[k] = [round(v) for v in c[k]] if k in c else None
    for k in ('eyebox', 'brow', 'crease', 'laugh'): c[k] = [[round(v) for v in r] for r in c[k]]
    c = {k: v for k, v in c.items() if v is not None}; c.update({'mouth': {**mouth, **c.get('mouth', {})}} if mouth else {}); c['jawTop'] = round(c['jawTop']); c['lashJoin'] = [round(v) for v in c['lashJoin']]; json.dump(dict(id=p['id'], head=c, body=b), open('recipe.json', 'w'), indent=1); check(d, E, M, c, b, full); print('recipe.json written. Now look at check_face.png, check_hair.png and check_body.png')
if __name__ == '__main__': main()
