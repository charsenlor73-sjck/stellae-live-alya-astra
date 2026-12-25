"""Reads a face straight off the drawing: eyes, lashes, brows, nose, mouth, jaw and ears, at any size and in any proportion.
Works on the bald face layer, where every feature stands alone on plain skin. All results are pixels of the 1254x1254 bust drawing."""
import cv2, numpy as np
from scipy import ndimage as ndi, optimize, interpolate
H = W = 1254; YY, XX = np.mgrid[0:H, 0:W].astype(np.float32); blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s); lum = lambda I: I @ np.array([.3, .59, .11], np.float32); smp = lambda I, x, y: ndi.map_coordinates(I, [np.atleast_1d(y), np.atleast_1d(x)], order=1, mode='nearest')
box = lambda m: (lambda y, x: (int(x.min()), int(y.min()), int(x.max()), int(y.max())))(*np.where(m)); disk = lambda r: (lambda g: (g[0] ** 2 + g[1] ** 2 <= r * r))(np.mgrid[-r:r + 1, -r:r + 1])
def comps(m, k=1): lab, n = ndi.label(m, np.ones((3, 3))); sz = ndi.sum(m, lab, range(1, n + 1)) if n else []; return lab, [i + 1 for i in np.argsort(sz)[::-1] if sz[i] >= k]
def skin_of(C, a): q = C[(a > .99) & (lum(C) > 150)]; q = q[lum(q) > np.percentile(lum(q), 35)]; return np.median(q, 0)
def poly_fit(x, y, w, deg, rounds=6):   # smooth curve that ignores outliers
    u = (x - x.mean()) / max(np.ptp(x) / 2, 1); k = np.ones(len(x)) * w
    for _ in range(rounds): p = np.polyfit(u, y, deg, w=k); r = np.abs(y - np.polyval(p, u)); k = w / (1 + (r / 2.0) ** 2)
    return lambda q: np.polyval(p, (np.asarray(q) - x.mean()) / max(np.ptp(x) / 2, 1))
def trace(E, a, log=lambda *q: None, narrow=False, lids=None):   # lids: hand-written points for the lids, [[upper, lower], [upper, lower]]. narrow: long, half-shaded eyes, where the white is a pinkish grey
    C = E; l = lum(C); sk = skin_of(C, a); ok = a > .97; loc = blur(np.where((ok & (np.abs(C - sk).max(2) < 40))[..., None], C, sk), 24); D = np.abs(C - loc).max(2) * ok; o = {}
    # --- the two eyes: the largest solid things on the skin, side by side
    core = cv2.morphologyEx(((D > (78 if narrow else 42)) & ndi.binary_erosion(ok, iterations=8)).astype(np.uint8), cv2.MORPH_OPEN, disk(4 if narrow else 6).astype(np.uint8)) > 0; lab, ids = comps(core, 300 if narrow else 500); best = None
    for i in range(min(7, len(ids))):
        for j in range(i + 1, min(7, len(ids))):
            A, B = box(lab == ids[i]), box(lab == ids[j]); A, B = (A, B) if A[0] < B[0] else (B, A); w0, w1 = A[2] - A[0], B[2] - B[0]; dy = abs((A[1] + A[3]) - (B[1] + B[3])) / 2; gap = (B[0] + B[2] - A[0] - A[2]) / 2
            if gap < max(w0, w1) or dy > .2 * gap: continue
            s = min((lab == ids[i]).sum(), (lab == ids[j]).sum()) * (1 - abs(w0 - w1) / (w0 + w1)) * (max(.05, 1 + 3 * ((A[1] + B[1]) / 2 - box(core)[1]) / gap) if narrow else 1); best = max(best or (-1,), (s, A, B))
    _, A, B = best; mid = np.array([(A[0] + A[2] + B[0] + B[2]) / 4, (A[1] + A[3] + B[1] + B[3]) / 4]); gap = (B[0] + B[2] - A[0] - A[2]) / 2; log('eyes', A, B)
    ang = np.linspace(0, 2 * np.pi, 48, endpoint=False); L1 = blur(l, 1.2); D1 = blur(D, 1.0); lashy = []
    for s, K in enumerate((A, B)):
        # iris: widest dark disc under the lashes, then its rim
        hh = K[3] - K[1]; tone = (C.max(2) - C.min(2)) - (sk.max() - sk.min()); st = blur(np.maximum(np.clip(150 - l, 0, 90) / 90, np.clip(np.abs(C - loc).sum(2) - 110, 0, 120) / 120), 1.5)
        def disc(p): x, y, r = p; rr = np.array([.3, .6, .88]); q = smp(st, x + np.outer(rr, np.cos(ang)).ravel() * r, y + np.outer(rr, np.sin(ang)).ravel() * r * 1.12).mean(); t = ang[(np.sin(ang) > -.35)]; return q - 1.0 * smp(st, x + np.cos(t) * r * 1.18, y + np.sin(t) * r * 1.3).mean() + r / hh * .25
        if narrow:   # half covered: look for the lower half of the rim, dark inside and bright outside. The width of the eye says how big it can be
            ww = K[2] - K[0]; cx = (K[0] + K[2]) / 2; tl = np.linspace(-.02 * np.pi, 1.02 * np.pi, 40); cs, sn = np.cos(tl), np.sin(tl)
            ey = blur(np.maximum(np.clip((165 - C.min(2)) / 80, 0, 1), np.clip((np.maximum(C[..., 1], C[..., 2]) - C[..., 0] + 8) / 30, 0, 1)), 1.); arc = lambda x, y, r, k: smp(ey, x + cs * (r + k), y + sn * (r * 1.1 + k))   # 1 on lash and iris, light or dark, 0 on skin and on the white
            fl = lambda x, y, r: smp(ey, x + np.outer([.3, .6, .85], cs).ravel() * r, y + np.outer([.3, .6, .85], sn).ravel() * r * 1.1).mean()
            g = [((arc(x, y, r, -2) - arc(x, y, r, 3)).mean() + .8 * fl(x, y, r) - .6 * abs(x - cx) / ww - .5 * abs(r / ww - .235) / .235, x, y, r) for r in np.arange(ww * .18, ww * .3, 1.5) for x in np.arange(cx - ww * .24, cx + ww * .24, 2) for y in np.arange(K[1] + hh * .05, K[3], 2)]
        else: g = [(disc((x, y, r)), x, y, r) for r in np.arange(hh * .26, hh * .56, max(1.5, hh * .035)) for x in np.arange(K[0] + r * .7, K[2] - r * .7, 3) for y in np.arange(K[1] + hh * .35, K[3] - r * .5, 3)]
        _, x, y, r = max(g)
        def rim(p, x=x, y=y, r=r):
            t = np.linspace(-.02 * np.pi, 1.02 * np.pi, 60); q = lambda k: smp(L1, p[0] + np.cos(t) * (p[2] + k), p[1] + np.sin(t) * (p[3] + k)); return -np.clip(q(2.5) - q(-2.5), -10, 90).mean() + 6 * ((p[3] / p[2] - 1.12) / .12) ** 2 + 3 * ((p[2] - r) / (r * .16)) ** 2 + 1.5 * ((p[0] - x) / 5) ** 2 + 1.0 * ((p[1] - y) / 8) ** 2
        q = min((optimize.minimize(rim, [x + dx, y + dy, r * f, r * f * 1.12], method='Nelder-Mead', options=dict(xatol=.1, fatol=.02)) for f in (.9, 1., 1.1) for dx in (-3, 3) for dy in (-5, 3)), key=lambda v: v.fun).x; ix, iy, rx, ry = q; o.setdefault('iris', []).append([ix, iy, rx, ry]); ie = ((XX - ix) / rx) ** 2 + ((YY - iy) / ry) ** 2
        if lids: up, lo = (np.array(sorted(q), float) for q in lids[s]); x0, x1 = up[0, 0], up[-1, 0]; gx = x0 + (x1 - x0) * (.5 - .5 * np.cos(np.pi * np.linspace(0, 1, 24))); u, v = (interpolate.PchipInterpolator(q[:, 0], q[:, 1])(gx) for q in (up, lo)); c0, c1 = [(u[i] + v[i]) / 2 for i in (0, -1)]
        else:
            # white of the eye: bright, and less orange than skin. It has to touch the iris
            wx0, wx1, wy0, wy1 = int(ix - rx * 2.7), int(ix + rx * 2.7), int(iy - ry * 1.7), int(iy + ry * 1.6); win = (XX > wx0) & (XX < wx1) & (YY > wy0) & (YY < wy1); warm = blur(C[..., 0] - C[..., 2], .7); sw = sk[0] - sk[2]
            bg = blur(C[..., 2] - C[..., 1], .7); sat = warm / np.maximum(C[..., 0], 1); white = win & (l > 112) & (D > 12) & (sat < sw / sk[0] * np.where(bg > (sk[2] - sk[1]) * .5, 1.45, 1.1)) & ((warm < sw * .52) | (bg > (sk[2] - sk[1]) * .5)) & (ie > .9); white |= (win & (l > 108) & (D > 12) & (bg > 1.5) & (sat < .31) & (ie > .9)) if narrow else False; m = cv2.morphologyEx((white | ((ie < 1) & win)).astype(np.uint8), cv2.MORPH_OPEN, disk(2).astype(np.uint8)) > 0; lab2, _ = ndi.label(m); m = lab2 == lab2[int(iy), int(ix)]; m &= (YY < iy + ry * 1.25)
            cols = np.where(m.any(0))[0]; x0, x1 = int(cols.min()), int(cols.max()); xs = np.arange(x0, x1 + 1); wm = m & (ie > 1.03); T, Bt, wt, wb = [], [], [], []
            for x_ in xs:
                v = np.where(m[:, x_])[0]; w_ = np.where(wm[:, x_])[0]; inside = abs(x_ - ix) < rx * .97
                if not inside: T.append(v.min()); Bt.append(v.max()); wt.append(1.); wb.append(1.); continue
                T.append(w_.min() if len(w_) > 4 and w_.min() < iy - ry * .2 else np.nan); wt.append(.5)   # over the iris the lash and the pupil are both dark: carry on from the white on both sides
                yb = int(iy + ry * np.sqrt(max(0, 1 - ((x_ - ix) / rx) ** 2))); z_ = np.where(D[yb - 14:yb + 9, x_] > 30)[0]; yb = min(yb, yb - 14 + int(z_.max())) if len(z_) and abs(x_ - ix) < rx * .8 else yb; Bt.append(yb); wb.append(.8 if abs(x_ - ix) < rx * .75 else .3)
            T, Bt, wt, wb = map(np.array, (T, Bt, wt, wb)); n = ~np.isnan(T); it = iy - ry * .98
            if narrow:   # the lash covers a good part of the iris: look for its lower edge beside the pupil
                V = blur(C.max(2), 1.); y_ = np.arange(int(iy - ry * 1.05), int(iy - ry * .1)); T[np.abs(xs - ix) < rx * 1.05] = np.nan
                for i, x_ in enumerate(xs):
                    if rx * .4 < abs(x_ - ix) < rx * .85: q = V[y_, x_]; k0 = int(np.argmin(q[:len(q) * 2 // 3])); up = np.where(q[k0:] > q[k0] + .3 * (np.percentile(q[k0:], 80) - q[k0]))[0]; T[i], wt[i] = y_[k0 + (up[0] if len(up) else 0)], .8
                ends = np.minimum(xs - x0, x1 - xs) < 3; T[ends], wt[ends] = np.nan, 0; n = ~np.isnan(T)
            U = poly_fit(xs[n], T[n], wt[n], 2 if narrow else 4)
            if not narrow and U(ix) < it - 1.5: v_ = np.abs(xs - ix) < rx * .45; T, wt = np.where(v_, it + ry * .5 * ((xs - ix) / rx) ** 2, T), np.where(v_, 1.2, wt); n = ~np.isnan(T); U = poly_fit(xs[n], T[n], wt[n], 5, 3)   # the lash covers the top of the iris: never let the lid line run above it
            Q = poly_fit(xs, Bt, wb, 5); gx = x0 + (x1 - x0) * (.5 - .5 * np.cos(np.pi * np.linspace(0, 1, 24))); u, v = U(gx), Q(gx); c0, c1 = [(u[i] + v[i]) / 2 for i in (0, -1)]
        t = np.clip(np.minimum(np.arange(24), np.arange(24)[::-1]) / 2.5, 0, 1); lin = np.linspace(c0, c1, 24); u, v = u * t + lin * (1 - t), v * t + lin * (1 - t); v = np.maximum(v, u + .1); o['U' + 'LR'[s]] = np.c_[gx, u]; o['L' + 'LR'[s]] = np.c_[gx, v]; h = float((v - u).max()); wd = x1 - x0
        # lashes: dark, joined to the band above the eye
        dk = (l < lum(sk) * .66) & (D > 40) & (XX > x0 - wd * .55) & (XX < x1 + wd * .55) & (YY > u.min() - h * .75) & (YY < v.max() + h * .1) & ~((ie < 1.02) & (YY > np.interp(XX[0], gx, u)[None] + 1)); lab3, id3 = comps(dk, 40); seed = [i for i in id3 if ((lab3 == i) & (np.abs(YY - np.interp(XX[0], gx, u)[None]) < h * .25) & (XX > x0) & (XX < x1)).sum() > 25]; la = np.isin(lab3, seed) if seed else dk; outer = 0 if s == 0 else 1
        far = la & ((XX < x0) if outer == 0 else (XX > x1)) & (np.abs(XX - (x0 if outer == 0 else x1)) > wd * .42); la &= ~far; b = box(la); eb = [b[0] - 4, b[1] - 4, b[2] + 4, int(max(b[3], v.max())) + 4]; o.setdefault('eyebox', []).append(eb); lashy.append(la)
        # under the outer corner the lash is thick: follow its lower edge
        k = 8; xe = gx[k] if outer == 0 else gx[23 - k]; xq = np.linspace(eb[0] if outer == 0 else xe, xe if outer == 0 else eb[2], 9); low = []
        for x_ in xq:
            z = np.where(la[:, int(np.clip(round(x_), 0, W - 1))])[0]; qv = float(np.interp(x_, gx, v)); low.append(max(z.max() + 3 if len(z) else -1, qv + 3 if gx[0] <= x_ <= gx[-1] else -1))
        low = np.array(low, float); bad = low < 0; low[bad] = np.interp(xq[bad], xq[~bad], low[~bad]) if (~bad).any() else v.max(); low = np.maximum.accumulate(low if outer == 0 else low[::-1]); low = low if outer == 0 else low[::-1]; o.setdefault('lashLow', []).append(np.c_[xq, low][::1 if outer == 0 else -1]); o.setdefault('laugh', []).append([eb[0] - 6, int(u.min() - h * .12), eb[2] + 6, int(v.max() + h * .28)])
    o['lashJoin'] = [8, 16]; eh = np.mean([o['L' + s][:, 1].max() - o['U' + s][:, 1].min() for s in 'LR'])
    # --- brows: the longest thing above each eye
    rest = ok & (D > 16) & ~ndi.binary_dilation(lashy[0] | lashy[1], iterations=3); lines = ndi.binary_erosion(ok, iterations=9)
    for s in (0, 1):
        e = o['eyebox'][s]; top = o['U' + 'LR'[s]][:, 1].min(); z = rest & lines & (D > 24) & (XX > e[0] - 10) & (XX < e[2] + 10) & ((XX < mid[0]) if s == 0 else (XX > mid[0])) & (YY > top - eh * 1.7) & (YY < top); lab, ids = comps(z, 30); sc = lambda i: (lambda b: (b[2] - b[0]) * float(D[lab == i].mean()) * (1.0 if (b[1] + b[3]) / 2 < e[1] + 10 else .35))(box(lab == i)); b = box(lab == max(ids[:6], key=sc)) if ids else (e[0], int(top - eh), e[2], int(top - eh * .7)); o.setdefault('brow', []).append([b[0] - 7, b[1] - 6, b[2] + 7, b[3] + 6]); o.setdefault('crease', []).append([e[0], int(max(b[1] + 4, top - eh * .62)), e[2], int(top + eh * .3)])
    # --- jaw: the nearest dark line around the face, followed from the chin up to both temples
    L2 = blur(lum(np.where(ok[..., None], C, sk)) * 1.0, 1.0); hole = ndi.binary_dilation(lashy[0] | lashy[1], iterations=2); [hole.__setitem__((slice(b[1], b[3]), slice(b[0], b[2])), True) for b in o['brow']]; rim_ = ok & ~ndi.binary_erosion(ok, iterations=5); lab, n = ndi.label(ndi.binary_dilation((D > 24) & ok, iterations=1) | rim_, np.ones((3, 3))); hole |= (lab > 0) & ~np.isin(lab, np.unique(lab[rim_])); edge = blur(l, 1.0); N = 260; best = None
    for f_ in (.32, .1, -.1):   # a wide, low face has its chin close to the eyes: look from further up as well
        ctr = np.array([mid[0], mid[1] + gap * f_]); th = np.linspace(np.radians(-118), np.radians(118), N); R = np.arange(gap * .45, gap * 1.9, 1.); X = ctr[0] + np.sin(th)[:, None] * R; Y = ctr[1] + np.cos(th)[:, None] * R; S = lambda k: smp(edge, (X + np.sin(th)[:, None] * k).ravel(), (Y + np.cos(th)[:, None] * k).ravel()).reshape(X.shape)
        w = max(3., gap * .03); mid_ = np.minimum(np.minimum(S(0), S(-1)), S(1)); inn = S(-w * 1.6); dark = np.clip(inn - mid_, 0, 70); hv = smp(hole.astype(np.float32), X.ravel(), Y.ravel()).reshape(X.shape) > .3; av = smp(a, X.ravel(), Y.ravel()).reshape(X.shape); dark[hv] = 0; skn = np.abs(smp(lum(loc), X.ravel(), Y.ravel()).reshape(X.shape) - inn); dark = np.where(skn < 46, dark, dark * .4); out = np.cumsum((av < .5), 1) > 3; cost = -dark + out * 60 + (R - R[0])[None] * .035 / max(gap / 170, 1)
        F = cost.copy(); P = np.zeros(F.shape, int)
        for i in range(1, N):
            c = np.stack([np.roll(F[i - 1], k) + abs(k) * 2.2 for k in range(-4, 5)]); c[:, :4] = 1e5; c[:, -4:] = 1e5; P[i] = c.argmin(0); F[i] += c.min(0)
        j = [int(F[-1].argmin())]
        for i in range(N - 1, 0, -1): j.append(j[-1] - (P[i, j[-1]] - 4))
        j = np.array(j[::-1]); r = ndi.gaussian_filter1d(R[j], 1.6); J = np.c_[ctr[0] + np.sin(th) * r, ctr[1] + np.cos(th) * r][::-1]; sc_ = np.mean(dark[np.arange(N), j]) - 60 * np.mean(out[np.arange(N), j]) + (6 if f_ == .32 else 0); best = max(best or (-1e9,), (float(sc_), -f_, J, th), key=lambda q: q[0])
    J, th = best[2:]; chin = J[np.abs(np.degrees(th[::-1])) < 25][:, 1].max(); log('chin', round(float(chin), 1))   # right temple first, then chin, then left temple
    # --- ears: what sticks out beyond the jaw line
    Z = np.zeros((H, W), np.uint8); cv2.fillPoly(Z, [np.int32(np.r_[J, [[J[-1][0], 0], [J[0][0], 0]]])], 1); er = (a > .5) & (cv2.dilate(Z, np.ones((3, 3), np.uint8), iterations=3) == 0) & (YY < chin - eh * .25) & (np.abs(XX - ctr[0]) > gap * .75); lab, ids = comps(er, 150); e0, e1 = [], []
    for s in (0, 1):
        q = [i for i in ids if (((XX < ctr[0]) == (s == 0)) & (lab == i)).sum() > 100][:1]
        for i in q: b = box(lab == i); e0.append(b[1]); e1.append(b[3])
    ears = [min(e0) - 6, max(e1) + 8] if e0 else [mid[1] - eh * .5, mid[1] + eh * .8]; o['ears'] = ears; jt = max(ears[0] - 6, J[[0, -1], 1].max() + 8); o['jawTop'] = float(jt); x0, x1 = J[:, 0].min(), J[:, 0].max(); keep = J[J[:, 1] > jt - 14]; o['jaw'] = np.r_[[[x1 + 60, 40], [x1 + 60, jt - 16]], keep[::4], [[x0 - 60, jt - 16], [x0 - 60, 40]]]; o['chin'] = float(chin); on = np.clip(J[J[:, 1] > mid[1] + gap * .4].round().astype(int), 4, W - 5); o['jawColor'] = np.median(np.array([C[y - 3:y + 4, x - 3:x + 4].reshape(-1, 3)[l[y - 3:y + 4, x - 3:x + 4].argmin()] for x, y in on if a[y - 5:y + 6, x - 5:x + 6].min() > .99 or abs(x - ctr[0]) < gap * .3]), 0); o['jawColor'][1] = min(o['jawColor'][1], o['jawColor'][2] + (o['jawColor'][0] - o['jawColor'][2]) * .42)
    # --- mouth and nose
    yb = max(o['L' + s][:, 1].max() for s in 'LR'); face_ = np.zeros((H, W), np.uint8); cv2.fillPoly(face_, [np.int32(np.round(o['jaw']))], 1); face_ = cv2.erode(face_, disk(max(6, int(gap * .06))).astype(np.uint8)) > 0; z = ok & face_ & (D > 34) & (np.abs(XX - mid[0]) < gap * .36) & (YY > mid[1] + (chin - mid[1]) * .42) & (YY < chin - max(9, gap * .055)) & (np.abs(XX - mid[0]) < (chin - YY) * 1.8 + 10); lab, ids = comps(ndi.binary_dilation(ndi.binary_dilation(z, iterations=2), np.ones((1, 17))), 30); ids = sorted(ids[:5], key=lambda i: -(z & (lab == i)).sum()); mb = box(z & (lab == ids[0])) if ids else (int(mid[0] - gap * .2), int(mid[1] + (chin - mid[1]) * .68), int(mid[0] + gap * .2), int(mid[1] + (chin - mid[1]) * .72)); o['mouthline'] = z & (lab == ids[0]) if ids else z; o['mouthbox'] = [mb[0] - 7, mb[1] - 6, mb[2] + 7, mb[3] + max(9, int(gap * .06))]
    z = ok & (D > 9) & (np.abs(XX - mid[0]) < gap * .1) & (YY > mid[1] + (chin - mid[1]) * .1) & (YY < mb[1] - 14); lab, ids = comps(ndi.binary_dilation(z, iterations=4), 60); nb = box(z & (lab == ids[0])) if ids else (int(mid[0] - 10), int(yb - 6), int(mid[0] + 10), int(yb + 12)); o['nose'] = [nb[0] - 5, nb[1] - 5, nb[2] + 5, nb[3] + 5]
    o['mid'] = mid; o['gap'] = gap; o['eyeH'] = eh; o['skin'] = sk; return o
def draw(E, o, k=2):
    x0, x1 = int(min(o['eyebox'][0][0], o['jaw'][:, 0].min() + 60)) - 30, int(max(o['eyebox'][1][2], o['jaw'][:, 0].max() - 60)) + 30; y0, y1 = int(o['brow'][0][1]) - 40, int(o['chin']) + 30; J = cv2.resize(E[max(0, y0):y1, max(0, x0):x1].clip(0, 255).astype(np.uint8)[..., ::-1], None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC); x0, y0 = max(0, x0), max(0, y0); t = lambda P: [np.int32(np.round((np.array(P, float).reshape(-1, 2) - [x0, y0]) * k))]; ln = lambda P, c, z=False: cv2.polylines(J, t(P), z, c, 1, cv2.LINE_AA)
    for s in 'LR': ln(o['U' + s], (0, 0, 255)); ln(o['L' + s], (200, 0, 200))
    ln(o['jaw'][2:-2], (0, 90, 255)); [cv2.ellipse(J, tuple(int(v) for v in t([x, y])[0][0]), (int(rx * k), int(ry * k)), 0, 0, 360, (255, 120, 0), 1, cv2.LINE_AA) for x, y, rx, ry in o['iris']]; [ln(P, (90, 90, 90)) for P in o['lashLow']]
    for n, c in (('eyebox', (120, 120, 120)), ('brow', (0, 150, 0)), ('crease', (0, 170, 200)), ('laugh', (200, 160, 0))): [cv2.rectangle(J, *[tuple(int(v) for v in p) for p in t(r)[0]], c, 1) for r in o[n]]
    for n in ('nose', 'mouthbox'): cv2.rectangle(J, *[tuple(int(v) for v in p) for p in t(o[n])[0]], (0, 150, 0), 1)
    for y in (*o['ears'], o['jawTop']): cv2.line(J, (0, int((y - y0) * k)), (26, int((y - y0) * k)), (255, 0, 0), 2)
    return J
def recipe(M, E, a, G, T, log=lambda *q: None, lids=None):
    """Everything the head builder needs, from the bust (M), the bald face lined up with it (E), and the laughing face (G). T is the average face, used only for how side strands are cut."""
    for narrow in ((True,) if lids else (False, True)):   # round eyes first; long half-shaded eyes need another look
        o = trace(E, a, log, narrow, lids); mid, gap, chin, eh = o['mid'], o['gap'], o['chin'], o['eyeH']; l = lum(E); sk = o['skin']; c = {}; hs = [o['L' + s][:, 1].max() - o['U' + s][:, 1].min() for s in 'LR']; ws = [np.ptp(o['U' + s][:, 0]) for s in 'LR']
        ok = min(hs) > .62 * max(hs) and min(ws) > .72 * max(ws) and max(hs) < gap * .75 and min(hs) > gap * (.1 if narrow else .16) and .5 < (chin - mid[1]) / gap < 1.9 and abs(o['iris'][0][1] - o['iris'][1][1]) < gap * .12
        if ok: break
    if not ok: raise ValueError('the traced eyes do not look like a pair')
    for k in ('UL', 'LL', 'UR', 'LR', 'iris', 'lashLow', 'lashJoin', 'eyebox', 'brow', 'crease', 'laugh', 'nose', 'mouthbox', 'jaw', 'jawTop', 'ears'): c[k] = o[k]
    F = np.array([mid[0], mid[1], gap, chin - mid[1]]); J = o['jaw'][2:-2]; half = min(1.35, np.ptp(J[:, 0]) / 2 / (gap * .93)); jx = J[:, 0]; c['faceBox'] = [int(jx.min()) + 24, int(min(b[1] for b in o['brow'])) - 6, int(jx.max()) - 24, int(chin) + 4]
    for k in ('sideL', 'sideR'): q = T[k].copy(); q[:, 0] = np.where(np.abs(q[:, 0]) > 2.4, q[:, 0], q[:, 0] * half); far = np.abs(q[:, 0]) > 2.4; q = q * F[2:] + F[:2]; q[:, 0] = np.where(far, -20 if k == 'sideL' else 1280, q[:, 0]); c[k] = q
    c['ears'] = [float(v) for v in o['ears']]; top = min(o['U' + s][:, 1].min() for s in 'LR'); c['topSplit'] = [top - eh * 2.3, top - eh * 1.85]
    # colours
    yy = int(chin) + 14; z = E[yy:yy + 30, int(mid[0]) - 50:int(mid[0]) + 50].reshape(-1, 3); z = z[a[yy:yy + 30, int(mid[0]) - 50:int(mid[0]) + 50].ravel() > .99]; z = np.median(z, 0) if len(z) > 200 else sk * .9; c['shade'] = [np.clip(sk + (z - sk) * min(3., 70 / max(8., float((sk - z).max()))), 60, 250), .5]; c['jawline'] = [o['jawColor'] * .95, max(1.3, gap / 170 * 1.3)]
    ii = np.zeros((H, W), bool); Z = np.zeros((H, W), np.uint8)
    for x, y, rx, ry in o['iris']: ii |= ((XX - x) / (rx * 1.12)) ** 2 + ((YY - y) / (ry * 1.12)) ** 2 < 1
    for s in 'LR': cv2.fillPoly(Z, [np.int32(np.r_[o['U' + s], o['L' + s][::-1]])], 1)
    w = ndi.binary_erosion(Z > 0, iterations=3) & ~ii & (l > 120); q = E[w] if w.sum() > 60 else np.array([[244, 238, 238.]]); ql = lum(q); c['white'] = [np.maximum(np.median(q[ql >= np.percentile(ql, 70)], 0), 238), np.clip(np.median(q[ql <= np.percentile(ql, 20)], 0), 165, 225), eh * .2, eh * .3]; c['blush'] = np.clip(np.array([250, 126, 110]) + (sk - [254, 230, 222]) * [0, 1, 2.2], 90, 252); c['lowLash'] = float(max(9.5, eh * .17)); c['jawExact'] = 1; c['off'] = [637 - mid[0], 534 - (mid[1] + chin) / 2]; ox, oy = c['off']
    c['eyeScale'] = round(float(np.mean(ws) / 92), 3)
    # the mouth: its own width, curve, line and colours, and the size and colours of the laugh
    m = o['mouthline']; x0, y0, x1, y1 = box(m); xs = np.arange(x0, x1 + 1); yy_ = np.array([np.average(np.where(m[:, x])[0], weights=np.clip(sk.mean() - E[np.where(m[:, x])[0], x].mean(1), 1, None)) if m[:, x].any() else np.nan for x in xs]); g = ~np.isnan(yy_); yy_ = np.interp(xs, xs[g], yy_[g]); n = len(xs); ye = (np.median(yy_[:max(3, n // 12)]) + np.median(yy_[-max(3, n // 12):])) / 2; ym = np.median(yy_[int(n * .4):int(n * .6)]); th = np.median([m[:, x].sum() for x in np.r_[xs[int(n * .08):int(n * .25)], xs[int(n * .75):int(n * .92)]]]); pick = lambda X: np.median([E[int(round(yy_[x - x0])), x] for x in X], 0); sag = float(ym - ye); lw = float(np.clip(th / 3.6, .75, 2.2))
    Q = dict(x=(x0 + x1) / 2 + ox - 642.5, y=ye + oy - 558 + .4, w=(n / 2) / 38.5, c=sag / 9, sm=max(sag * 1.18, sag + 1.5), up=3, ws=1.03, lw=lw, lip=.55, mid=pick(xs[int(n * .4):int(n * .6)]), end=pick(np.r_[xs[int(n * .06):int(n * .2)], xs[int(n * .8):int(n * .94)]]))
    d = np.abs(G - sk).max(2); z = (d > 46) & (np.abs(XX - mid[0]) < gap * .55) & (YY > mid[1] + (chin - mid[1]) * .35) & (YY < chin - gap * .03) & (np.abs(XX - mid[0]) < (chin - YY) * 1.9 + 8); lab, ids = comps(ndi.binary_closing(z, iterations=3), 300)
    if ids:
        b = lab == ids[0]; b = ndi.binary_fill_holes(b); X0, Y0, X1, Y1 = box(b); inn = ndi.binary_erosion(b, iterations=5); red = inn & (G[..., 0] - G[..., 1] > 50); hh = Y1 - Y0; up = red & (YY < Y0 + hh * .5); dn = red & (YY > Y0 + hh * .68); dark = lambda k, p, side: np.median(G[k][lum(G[k]) <= np.percentile(lum(G[k]), p)] if side < 0 else G[k][lum(G[k]) >= np.percentile(lum(G[k]), p)], 0) if k.sum() > 40 else None
        q = [dark(up, 45, -1), dark(red, 35, -1), dark(dn, 40, 1)]
        if all(v is not None for v in q) and .12 * gap < X1 - X0 < 1.1 * gap: Q.update(big=float(np.clip((X1 - X0) / 2 / 44, .4, 2.4)), tall=float(np.clip(hh / 53, .35, 2.4)), **{'in': ['#%02x%02x%02x' % tuple(int(v) for v in p) for p in q]})
        log('laugh', X1 - X0, hh)
    c['mouth'] = {k: ([round(float(t)) for t in v] if isinstance(v, np.ndarray) else round(float(v), 3) if not isinstance(v, list) else v) for k, v in Q.items()}; return c, o
