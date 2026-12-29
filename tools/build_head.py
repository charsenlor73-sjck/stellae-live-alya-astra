"""Head builder: six drawings of one character -> layered head for the rig.
   python -I build_head.py recipe.json out_dir
   python -I build_head.py --effects-only characters/<id>/head
Reads (paths come from the recipe): bust, front hair, back hair, bald face with features, laughing face.
Landmarks in the recipe are pixels of the 1254x1254 bust drawing. `off` moves them onto the rig's head."""
import cv2, json, os, sys, numpy as np
from scipy import ndimage as ndi, optimize
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
POOL, JOBS = ThreadPoolExecutor(6), []
def put(im, path, **k): JOBS.append(POOL.submit(im.save, path, **k))   # writing the pictures takes longest: do several at once
H = W = 1254
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
lum = lambda I: I @ np.array([.3, .59, .11], np.float32)
most = lambda m: (lambda l: l[0] == 1 + int(np.argmax(ndi.sum(m, l[0], range(1, l[1] + 1)))) if l[1] else m)(ndi.label(m))
big = lambda m, k: (lambda l: np.isin(l[0], 1 + np.where(np.array(ndi.sum(m, l[0], range(1, l[1] + 1))) > k)[0]))(ndi.label(m))
gray = lambda I: cv2.cvtColor(I.clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)

def rd(p):
    I = cv2.imread(p); assert I is not None, 'missing image: ' + p
    if I.shape[:2] != (H, W): I = cv2.resize(I, (W, H), interpolation=cv2.INTER_AREA)
    return cv2.cvtColor(I, cv2.COLOR_BGR2RGB).astype(np.float32)
def bleed(C, a, thr=.92):
    i = ndi.distance_transform_edt(a < thr, return_distances=False, return_indices=True); C = np.where((a < thr)[..., None], C[i[0], i[1]], C).copy(); C[..., 1] = np.minimum(C[..., 1], np.maximum(C[..., 0], C[..., 2])); return C
def degreen(C, a, how):
    """Take leftover green-screen light out of a part. 'lilac': nothing on it is green or yellow. 'violet': nothing on it is greener than it is red or blue. 'hair': learn how green this hair is at each brightness and allow no more. 'body': green may not be the strongest colour."""
    if not how: return C
    m = np.maximum(C[..., 0], C[..., 2]); C = C.copy()
    if how == 'lilac': cap = (C[..., 0] + C[..., 2]) / 2 + 1
    elif how == 'violet': cap = np.minimum(C[..., 0], C[..., 2]) + 2
    elif how == 'body': cap = m * .985
    else:
        so = ndi.binary_erosion(a > .97, iterations=5); b = (m / 16).astype(int).clip(0, 15); r = C[..., 1] / np.maximum(m, 1); q = np.array([np.percentile(r[so & (b == i)], 88) if (so & (b == i)).sum() > 200 else np.nan for i in range(16)]); ok = ~np.isnan(q)
        if ok.sum() < 3: return C
        cap = np.interp(m, (np.arange(16)[ok] + .5) * 16, np.minimum(q[ok], .99) + .012) * m; cap = np.maximum(cap, (C[..., 0] + C[..., 2]) / 2)   # white highlights are not green
        rim = 1 - np.clip((ndi.distance_transform_edt(a > .5) - 2) / 4, 0, 1); drk = 1 - np.clip((m - 110) / 90, 0, 1); lo_ = np.minimum(C[..., 0], C[..., 2]); cap = cap * (1 - rim * drk) + np.minimum(cap, lo_ + (m - lo_) * .37) * rim * drk   # dark outlines sat right on the green
    C[..., 1] = np.minimum(C[..., 1], cap); return C
def key(I, lo=.10, hi=.82):
    bg = np.array([np.median(np.r_[I[:24, :24, i].ravel(), I[:24, -24:, i].ravel()]) for i in range(3)], np.float32); ex = I[..., 1] - np.maximum(I[..., 0], I[..., 2])
    a = np.clip((1 - np.clip(ex / (bg[1] - max(bg[0], bg[2])), 0, 1) - lo) / hi, 0, 1); F = ((I - (1 - a[..., None]) * bg) / np.maximum(a[..., None], .12)).clip(0, 255)
    return np.where(a[..., None] > .92, I, F), a.astype(np.float32)
def edges(C, a):
    """Clean cut-out edges: smooth the edge colour (no dotted outlines), then limit green to what the nearest solid colour has.
    If the edge is a different material than that neighbour (pale strand over dark hair), fall back to a neutral limit."""
    C = C.clip(0, 255); w = np.clip((a - .3) / .65, 0, 1) ** 2; q = blur(w, 1.1); S_ = blur(C * w[..., None], 1.1) / np.maximum(q, 1e-3)[..., None]; k = (ss(.90, .99, a) + (q < .02)).clip(0, 1)[..., None]; C = S_ * (1 - k) + C * k
    so = (ndi.minimum_filter(a, 3) > .97).astype(np.float32); d, i = ndi.distance_transform_edt(so < .5, return_indices=True); N = blur(C * so[..., None], 1.5) / np.maximum(blur(so, 1.5), 1e-3)[..., None]; N = N[i[0], i[1]]; hue = lambda I: np.log((I[..., 2] + 10) / (I[..., 0] + 10)); sim = np.exp(-np.abs(hue(C) - hue(N)) / .3)
    lim = np.maximum(C[..., 0], C[..., 2]) * (N[..., 1] / np.maximum(np.maximum(N[..., 0], N[..., 2]), 8) + .02) * sim + (C[..., 0] + C[..., 2]) / 2 * (1 - sim); e = np.clip(1 - (ndi.minimum_filter(a, 9) - .9) / .08, 0, 1); C = C.copy(); C[..., 1] = C[..., 1] * (1 - e) + np.minimum(C[..., 1], lim) * e
    i = ndi.distance_transform_edt(a < .12, return_distances=False, return_indices=True); return np.where((a < .12)[..., None], C[i[0], i[1]], C)
def align(A, B, m):
    "small affine drift between two drawings of the same head"
    T = np.eye(2, 3, dtype=np.float32)
    try: cc, T = cv2.findTransformECC(cv2.GaussianBlur(gray(A), (0, 0), 1.5), cv2.GaussianBlur(gray(B), (0, 0), 1.5), T, cv2.MOTION_AFFINE, (3, 90, 1e-6), m, 5)
    except cv2.error: return B, 0, 0
    d = np.abs(T @ np.array([[450, 800, 627], [430, 430, 620], [1, 1, 1]], np.float32) - np.array([[450, 800, 627], [430, 430, 620]], np.float32)).max()
    if cc < .6 or d > 24: return B, cc, -d
    return cv2.warpAffine(B, T, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE).clip(0, 255), cc, d
def snap(P, I, y0, c, still=None):
    "smooth the jaw points, then pull them onto the darkest line nearby"
    P = np.array(P, np.float32); n = len(P); Q = []
    for i in range(n):
        p0, p1, p2, p3 = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        if min(p0[1], p1[1], p2[1], p3[1]) < y0: Q.append(p1); continue
        for t in np.linspace(0, 1, 14, endpoint=False): Q.append(.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    Q = np.array(Q, np.float32); l = blur(lum(I), .9); T = np.roll(Q, -1, 0) - np.roll(Q, 1, 0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-3); N = np.stack([-T[:, 1], T[:, 0]], 1); N *= np.sign(((Q - np.array(c)) * N).sum(1))[:, None]
    off = np.zeros(len(Q)); d = np.arange(-6, 6.01, .25)
    for i, q in enumerate(Q):
        if q[1] > y0 + 4: v = ndi.map_coordinates(l, [q[1] + d * N[i, 1], q[0] + d * N[i, 0]], order=1) + np.abs(d) * (2.2 if still is None or q[1] > still else 40); off[i] = d[v.argmin()]
    off = ndi.gaussian_filter1d(ndi.median_filter(off, 13, mode='wrap'), 3, mode='wrap'); return Q + N * off[:, None], N, off
def stroke(P, w, f=.45):
    S = 8; P = np.array(P, np.float32); x0, y0 = np.floor(P.min(0) - 6).astype(int); x1, y1 = np.ceil(P.max(0) + 6).astype(int); m = np.zeros(((y1 - y0) * S, (x1 - x0) * S), np.uint8)
    for a, b in zip(P[:-1], P[1:]): cv2.line(m, tuple(np.round((a - [x0, y0]) * S).astype(int).tolist()), tuple(np.round((b - [x0, y0]) * S).astype(int).tolist()), 255, max(1, int(round(w * S))), cv2.LINE_AA)
    o = np.zeros((H, W), np.float32); o[y0:y1, x0:x1] = cv2.resize(m, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA) / 255.; return blur(o, f)
def poly(P, f=.8):
    S = 4; m = np.zeros((H * S, W * S), np.uint8); cv2.fillPoly(m, [np.round(np.array(P, np.float32) * S).astype(np.int32)], 255); m = cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255; return blur(m, f) if f else m
rect = lambda b, f=1.5: poly([(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])], f)
def tone(src, ref, v, s=14):
    v = v.astype(np.float32); w = blur(v, s)[..., None]; d = blur((ref - src) * v[..., None], s) / np.maximum(w, 1e-3); g = ((ref - src) * v[..., None]).sum((0, 1)) / max(v.sum(), 1); k = np.clip(w * 4, 0, 1); return (src + d * k + g * (1 - k)).clip(0, 255)
def fill(I, m):
    "paint the features out: multi-scale blur of the skin around them"
    l = lum(I); ok = (m < .02) & (l > 100); v = (1 - m) * (l > np.median(l[ok]) - 16); v = np.minimum(v, ndi.minimum_filter(v, 5)); v = np.where(m < .02, np.maximum(v, 0), v)[..., None]; keep = (1 - m)[..., None]; acc = np.zeros_like(I); w = np.zeros((H, W, 1), np.float32)
    for s in (5, 9, 16, 28, 50, 90):
        b = blur(I * v, s); q = blur(v[..., 0], s)[..., None]; k = np.clip(q * 3 - .25, 0, 1) * (1 - w); acc += b / np.maximum(q, 1e-3) * k; w += k
    return I * keep + (acc / np.maximum(w, 1e-3)) * (1 - keep)
def fit_iris(I, op, side):
    "fit a super-ellipse to the dark rim of the iris"
    l = lum(I); in_ = op > .97; sat = (I.max(2) - I.min(2)) / np.maximum(I.max(2), 1); col = in_ & ((l < 120) | (sat > .42)); col = big(ndi.binary_opening(col, iterations=1), 200); lab, n = ndi.label(ndi.binary_closing(col, iterations=3)); sz = ndi.sum(col, lab, range(1, n + 1)); col = ndi.binary_fill_holes(lab == 1 + int(np.argmax(sz)))
    ys, xs = np.where(col); E = []
    for y in range(ys.min() + 2, ys.max() + 1):
        r = np.where(col[y])[0]
        if len(r) < 6: continue
        for x, s in ((r[0], -1), (r[-1], 1)):
            if op[y, max(0, min(W - 1, x + 3 * s))] > .9: E.append((x + .5 * s, y))
    E = np.array(E, float); x0, x1 = E[:, 0].min(), E[:, 0].max(); yb = ys.max()
    f = lambda p: (np.abs((E[:, 0] - p[0]) / p[2]) ** 2.15 + np.abs((E[:, 1] - p[1]) / p[3]) ** 2.15) ** (1 / 2.15) - 1
    r = optimize.least_squares(lambda p: np.r_[f(p) * 24, (p[3] / p[2] - 1.08) * 14], [(x0 + x1) / 2, yb - 26, (x1 - x0) / 2, 27], bounds=([(x0 + x1) / 2 - 4, yb - 34, (x1 - x0) / 2 - 2, 20], [(x0 + x1) / 2 + 4, yb - 16, (x1 - x0) / 2 + 3, 36]), loss='soft_l1', f_scale=1.); return [round(float(v), 2) for v in r.x]

def face_effects(out, head):
    """Write just the five colour effects, in the unfitted head's coordinates.

    Use the saved face alpha in both build modes. Nothing is sampled from a
    flattened portrait, and a rebuild never needs to reopen the source art.
    """
    layers = head['layers']
    face = layers['face']
    with Image.open(os.path.join(out, 'face.webp')) as im:
        alpha = np.asarray(im.getchannel('A'), np.float32) / 255
    assert alpha.shape == (face['h'], face['w'])
    left, right = (head['eyes'][s] for s in 'LR')
    cx = (left['cx'] + right['cx']) * .5
    cy = (left['cy'] + right['cy']) * .5
    unit = (right['cx'] - left['cx']) / 200
    yy, xx = np.indices(alpha.shape, np.float32)
    x = (xx + face['x'] + .5 - cx) / unit
    y = (yy + face['y'] + .5 - cy) / unit
    # Feather *inside* the jaw and temples, even when the face turns.
    skin = alpha * ss(2, 25, ndi.distance_transform_edt(alpha > .94) / unit)

    def save(name, rgb, opacity):
        a = (255 * np.clip(opacity * skin, 0, 1)).round().astype(np.uint8)
        rows, cols = np.nonzero(a)
        x0, y0 = max(0, int(cols.min()) - 3), max(0, int(rows.min()) - 3)
        x1, y1 = min(face['w'], int(cols.max()) + 4), min(face['h'], int(rows.max()) + 4)
        rgba = np.empty((*a.shape, 4), np.uint8)
        rgba[:, :, :3] = np.round(rgb)
        rgba[:, :, 3] = a
        im = Image.fromarray(rgba[y0:y1, x0:x1])
        im.save(os.path.join(out, name + '.webp'), lossless=True, method=6, exact=True)
        layers[name] = dict(x=face['x'] + x0, y=face['y'] + y0, w=x1-x0, h=y1-y0)

    def tint(light, dark, strength):
        return light + (np.array(dark) - light) * strength[..., None]

    # Two overlapping washes follow each zygomatic arch. Keep a clear
    # central channel in the everyday blush, including the feathered edge.
    u = np.abs(x)
    v = y - 66 + .125 * (u - 116) + .019 * x
    def wash(dx, dy, sx, sy):
        return np.exp(-.5 * ((dx / sx)**2 + (dy / sy)**2))
    bloom = .66 * wash(u - 120, v, 43, 23) + .34 * wash(u - 98, v + 5, 58, 33)
    cheeks = bloom * ss(27, 84, u) * ss(18, 47, y)
    save('blush', tint([255, 183, 172], [255, 169, 158], cheeks), .44 * cheeks)

    # A warmer second pass melts into the bridge below the eyes. Use the
    # union of the two washes to avoid a seam or doubled colour at the nose.
    bridge = wash(x, y - 53 - .0009*x*x, 99, 27)
    outer = wash(u - 123, v + 3, 57, 34)
    heat = (1 - (1 - .67 * bridge) * (1 - .62 * outer)) * ss(-18, 34, y)
    save('blush_heavy', tint([255, 156, 145], [255, 133, 125], outer), .56 * heat)

    # Each stroke has its own start, run, rise, width in the 1254 drawing,
    # opacity and bow. Analytic edge coverage preserves subpixel tips.
    marks = [
        [(-151, 66, 8, 11, .83, .28, .20), (-144, 72, 15, 16, 1.02, .36, -.33),
         (-131, 70, 11, 15, .89, .31, .21), (-124, 75, 18, 21, 1.11, .40, -.27),
         (-111, 72, 12, 17, 1.04, .36, .32), (-99, 71, 13, 13, .94, .34, -.22),
         (-90, 67, 8, 10, .81, .28, .13)],
        [(80, 66, 8, 10, .83, .28, .16), (88, 69, 11, 15, .96, .34, -.24),
         (99, 72, 17, 19, 1.10, .39, .32), (111, 68, 10, 14, .90, .30, -.21),
         (117, 71, 15, 20, 1.12, .41, -.36), (130, 66, 14, 14, .98, .35, .23),
         (142, 62, 7, 11, .82, .28, -.11)]
    ]
    ink = np.zeros_like(x)
    for cheek in marks:
        for x0, y0, dx, dy, width, opacity, bow in cheek:
            length = np.hypot(dx, dy)
            along = np.clip(((x - x0)*dx - (y - y0)*dy) / length**2, 0, 1)
            arc = 4 * along * (1 - along)
            dist = np.abs(((x - x0)*dy + (y - y0)*dx) / length + bow*arc) * unit
            coverage = np.clip(.5 + .5*width*arc**.38 - dist, 0, 1)
            ink = np.maximum(ink, opacity * coverage * ss(0, .26, arc))
    save('blush_lines', [242, 142, 136], ink)

    # Darkest at the bang roots. The lower boundary curves around the
    # eye sockets and reaches zero before the upper lashes.
    depth = y - 10 * wash(x, 0, 43, 1) + 8 * (x / 184)**2
    shade = ss(-350, -207, depth) * (1 - ss(-114, -36, depth))
    save('eye_shadow', tint([156, 119, 112], [139, 103, 98], shade), .88 * shade)

    # Small bead low on the cheek, with a warm refracted rim and a glint.
    dx, dy = x + 118, y - 99
    radius = np.hypot((dx + .10*dy) / (4.7 + .15*np.clip(dy, -8, 5)), dy / 7.7)
    light = wash(dx+1.4, dy+2.1, 1.5, 2.25) + .68 * wash(dx, dy-4.6, 3.2, 1.25)
    pearl = tint([189, 150, 142], [242, 249, 246], 1 - ss(.61, 1, radius))
    save('sweat', tint(pearl, [255, 255, 255], light),
         (1 - ss(.90, 1.12, radius)) * (.38 + .38*ss(.56, .95, radius) + .60*light))


def build(c, out):
    os.makedirs(out, exist_ok=True); g = lambda k: rd(c.get('files', {}).get(k, k + '.png')); ox, oy = c.get('off', [0, 0]); mono = c.get('mono', False); L = {}; rep = {}
    M = g('bust'); en = np.zeros((H, W), np.uint8); x0, y0, x1, y1 = c['faceBox']; en[y0:y1, x0:x1] = 255
    E, cc, d = align(M, g('face'), en); rep['face'] = (round(float(cc), 3), round(float(d), 1)); F0 = g('front'); hm = (ndi.binary_erosion(key(F0)[1] > .95, iterations=4) * 255).astype(np.uint8); F0, cc, d = align(M, F0, hm); rep['front'] = (round(float(cc), 3), round(float(d), 1)); B0 = g('back')
    def add(id, C, a, **k):
        a = np.clip(a, 0, 1); ys, xs = np.where(a > .012); p = 3; x0, x1, y0, y1 = max(xs.min() - p, 0), min(xs.max() + p + 1, W), max(ys.min() - p, 0), min(ys.max() + p + 1, H)
        if id.startswith('hair') or c.get('noGreen') == 'lilac': C = degreen(C, a, {'lilac-hair': 'lilac', 'violet-hair': 'violet'}.get(c.get('noGreen'), c.get('noGreen')))
        if mono and id not in c.get('keepColor', []) and not id.startswith('iris'):   # manga: ink only, except parts that keep their colour
            q = (C.max(2) - C.min(2)) / np.maximum(C.max(2), 1); s = ss(.18, .34, blur(q, 1.2))[..., None] if id.startswith('hair') else 0; C = lum(C)[..., None] * (1 - s) + C * s
        im = np.dstack([C, a * 255]).clip(0, 255).round().astype(np.uint8); put(Image.fromarray(im[y0:y1, x0:x1], 'RGBA'), f'{out}/{id}.webp', quality=93, method=5, exact=True); L[id] = dict(x=int(x0 + ox), y=int(y0 + oy), w=int(x1 - x0), h=int(y1 - y0), **k)
    # front hair, charms
    CF, aF = key(F0); aF = aF * blur(big(aF > .3, 120).astype(np.float32), .6).clip(0, 1) ** .5; lab, _ = ndi.label(aF > .25); gone = np.zeros((H, W), np.float32)
    for q in c.get('charms', []):
        x, y = q['seed']; i = lab[y, x]; assert i, f'charm seed {q} is not on the drawing'; m = blur(ndi.binary_dilation(lab == i, iterations=2).astype(np.float32), .5).clip(0, 1); add(q['id'], CF, aF * m, base='drop', c=[q['pivot'][0] + ox, q['pivot'][1] + oy], sw=q.get('sw', .16)); gone = np.maximum(gone, m)
    aF = aF * (1 - gone); CM, aM = key(M)
    for q in c.get('trim', []): aF = aF * (1 - poly(q, 1.2))   # tips of hair that are not there in the bust
    solid = ndi.binary_erosion(aF > .95, iterations=2); ok = solid & (aM > .97) & (np.abs(CF - M).max(2) < 60); Ct = tone(CF, M, ok, 9); sim = 1 - ss(18, 44, blur(np.abs(Ct - M).max(2), 2)); w = blur(ndi.binary_erosion(solid, iterations=1).astype(np.float32), 1.2) * sim * (aM > .97); CH = edges(Ct * (1 - w[..., None]) + M * w[..., None], aF)
    mL, mR = poly(c['sideL'], 1), poly(c['sideR'], 1); er = lambda m: ndi.grey_erosion(m, size=(11, 11)); t0, t1 = c.get('topSplit', [222, 250])
    add('hair_sideL', CH, aF * mL); add('hair_sideR', CH, aF * mR); add('hair_bangs', CH, aF * np.clip(1 - er(mL) - er(mR), 0, 1) * ss(t0, t0 + 4, YY), y0=t0 + oy + 14); add('hair_top', CH, aF * (1 - ss(t0 + 14, t1, YY)))
    # back hair
    CB, aB = key(B0); vis = (aB > .97) & (aF < .02) & (aM > .97) & (np.abs(CB - M).max(2) < 60); fit_ = vis.sum() / max(1, ((aB > .97) & (aF < .02) & (aM > .97)).sum()); rep['back match'] = round(float(fit_), 2); CB = edges(tone(CB, M, vis, 16) if fit_ > .8 else (CB + np.median((M - CB)[vis], 0).clip(-14, 14) if vis.sum() > 2000 else CB).clip(0, 255), aB); cx = 637 - ox
    if c.get('backFit', True): k = .915 + .085 * ss(230, 460, YY); s = YY - 16 * (1 - ss(60, 320, YY)); mx, my = ((XX - cx) / k + cx).astype(np.float32), s.astype(np.float32); CB, aB = cv2.remap(CB, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE), cv2.remap(aB, mx, my, cv2.INTER_LINEAR, borderValue=0)
    add('hair_back', CB, aB)
    # face
    CE, aE = key(E); le = lum(CE); jy = c['jawTop']; jq, jn, jo = snap(c['jaw'], E, jy, (cx, y0), c['ears'][1] + 14 if c.get('jawExact') else None); rep['jaw'] = round(float(np.abs(jo).max()), 1); jc, jw = c['jawline']; mj = poly(jq + jn * jw, .4); mi = poly(jq - jn * c.get('inset', 3.2), 0) > .5
    lids = ((c['UL'], c['LL']), (c['UR'], c['LR'])); op = [poly(U + Q[::-1], .5) for U, Q in lids]; lashes = []; iris = []; skin = float(np.median(le[(aE > .99) & (op[0] + op[1] < .01) & (le > 150)])); hi, lo = c.get('lash', [skin * .84, skin * .38])
    fine = c.get('lidThin', 1) != 1
    for i, (U, Q) in enumerate(lids):
        x0, y0, x1, y1 = c['eyebox'][i]; k = c['lashJoin'][i]; B = [tuple(p) for p in c['lashLow'][i]]; U = [tuple(p) for p in U]; Q = [tuple(p) for p in Q]
        P = ([(x0, y0), (x1, y0), (x1, U[-1][1] + 3)] + U[::-1] + Q[1:k + 1] + B[::-1]) if i == 0 else ([(x1, y0), (x0, y0), (x0, U[0][1] + 3)] + U + Q[::-1][1:len(Q) - k] + B[::-1])
        a = np.clip((hi - le) / (hi - lo), 0, 1) * poly(P, .45); core = big(ndi.binary_closing(a > .55, iterations=1), 90)
        if fine:   # a low brow that reaches into the eye box is not a lash
            lb, n = ndi.label(core); br = rect(c['brow'][i], 1) > .5; sz = ndi.sum(core, lb, range(1, n + 1)); core = np.isin(lb, [t for t in range(1, n + 1) if t == 1 + int(np.argmax(sz)) or (br & (lb == t)).sum() < .6 * sz[t - 1]])
        a = a * blur(ndi.binary_dilation(core, iterations=2).astype(np.float32), .6).clip(0, 1)
        if fine: z = poly([(x, y + 1.0) for x, y in Q] + [(x + (x - Q[len(Q) // 2][0]) * .12, y + c.get('lowLash', 9.5)) for x, y in Q[::-1]], 1.0); a = np.maximum(a, np.clip((skin * .93 - le) / (skin * .5), 0, 1) * z)   # the lower lashes close with the eye instead of staying on the skin
        lashes.append(a); iris.append(c['iris'][i] if c.get('iris') else fit_iris(CE, op[i], i))
    rep['iris'] = iris; la = np.maximum(*lashes); m = np.zeros((H, W), np.float32)
    for b in c['eyebox'] + c['brow'] + c['crease'] + [c['nose'], c['mouthbox']]: m = np.maximum(m, rect(b, 2))
    for i, (U, Q) in enumerate(lids): m = np.maximum(m, (blur(np.maximum(lashes[i], op[i]), 4) > .02).astype(np.float32)); m = np.maximum(m, poly([(x, y - 3) for x, y in Q] + [(x, y + 12) for x, y in Q[::-1]], 2))
    if c.get('faceEffects'):
        # The drawing may already have cheek hatching. Keep it out of the neutral skin.
        for x, y, rx, ry in iris:
            m = np.maximum(m, 1 - ss(.85, 1.35, np.hypot((XX - x) / (2.1 * rx), (YY - y - 1.8 * ry) / ry)))
    m = np.clip(m * 1.6, 0, 1)
    # Cyan highlights can key out like the background. Restoring the original
    # colour inside those holes used to leave a blue square on the closed eye.
    inn = ndi.grey_erosion(mj * ndi.binary_fill_holes(aE > .98), size=(9, 9))
    base = fill(np.where((inn > .5)[..., None], CE, fill(CE, 1 - inn)), m)
    base = np.where((inn > .5)[..., None], base, CE)
    diff = np.abs(CE - base).max(2); low = ss(jy - 6, jy + 6, YY); face = aE * mj * (1 - low) + mj * low; j = ndi.distance_transform_edt(~mi, return_distances=False, return_indices=True); base = base * (1 - low[..., None]) + np.where(mi[..., None], base, blur(base[j[0], j[1]], 1.2)) * low[..., None]; jl = jq[jq[:, 1] > jy - 2]; jl = jl[np.argsort(np.unwrap(np.arctan2(jl[:, 0] - cx, -(jl[:, 1] - c['mouthbox'][1]))))] if False else jl; ln = stroke(jl, jw * 1.5)[..., None] * low[..., None] * .95; FC = base.copy()
    left = []   # what is left of the iris and the white below the lid line must not stay on the skin when the eye closes
    for i_, (U, Q) in enumerate(lids):
        ex, ey, rx, ry = iris[i_]; near_ = poly([(x, y - 2) for x, y in Q] + [(x, y + 5) for x, y in Q[::-1]], 0) > .5; q = ((np.hypot((XX - ex) / rx, (YY - ey) / ry) < 1.05) & (YY < ey + ry + 3)) | (near_ & (le > skin + 5)); left.append(blur(ndi.binary_dilation(q, iterations=1).astype(np.float32), .7).clip(0, 1) if c.get('fit') else 0)
    for i_, (U, Q) in enumerate(lids): z = poly([(x, y + 1.0) for x, y in Q] + [(x + (x - Q[len(Q) // 2][0]) * .12, y + c.get('lowLash', 9.5)) for x, y in Q[::-1]], 1.0) * (1 - np.clip(blur(la, 1) * 3, 0, 1)); ox0, ox1 = Q[0][0], Q[-1][0]; t_ = (XX - ox0) / (ox1 - ox0); t_ = t_ if i_ == 0 else 1 - t_; z = z * (ss(0, .16, t_) * ss(.03, .3, 1 - t_) if c.get('jawExact') else 1); z = z * (0 if fine else 1 - left[i_]); FC = FC * (1 - z[..., None]) + CE * z[..., None]
    FC = FC * (1 - ln) + np.array(jc, np.float32) * ln; add('face', FC, face)
    # ears, with the earrings painted out
    e0, e1 = c['ears']; ear = aE * (1 - mj) * (YY > e0) * (YY < e1); EC = CE
    if gone.max() > 0: gm = (ndi.binary_dilation(gone > .2, iterations=3)).astype(np.uint8) * 255; EC = cv2.inpaint(CE.clip(0, 255).astype(np.uint8), gm, 6, cv2.INPAINT_TELEA).astype(np.float32); s = blur(((ear > .5) & (gm == 0)).astype(np.float32), 5); ear = np.where(gm > 0, ear * (YY < c.get('lobe', e1)), ear)
    sk = np.median(CE[(ear > .95) & (le > np.percentile(le[ear > .95], 60))], 0) * (np.array([.965, .90, .89], np.float32) if not mono else .93); el, er_ = ear * (XX < cx), ear * (XX > cx); ext = np.zeros_like(ear)
    for t in range(2, 36, 2): ext = np.maximum(ext, np.maximum(ndi.shift(el, (-t * .12, t), order=1), ndi.shift(er_, (-t * .12, -t), order=1)))
    ext = ext * (mj > .02); add('ears', np.where((mj > .02)[..., None], sk, EC), np.maximum(ear, ext))
    add('nose', CE, ss(3, 13, diff) * rect(c['nose'], 1) * (1 if c.get('noseLight', True) else ss(2, 10, blur(lum(base) - le, .7))))
    # Legacy and monochrome packs without separate effect layers.
    if not c.get('faceEffects'):
        bk = 1 / c['fit'][0] if c.get('fit') else 1; by = (c['LL'][len(c['LL']) // 2][1] + 40 * bk); bl = np.zeros((H, W), np.float32); bc = c.get('blush', [246, 120, 116])
        for X0 in (np.mean([p[0] for p in c['UL']]) - 14 * bk, np.mean([p[0] for p in c['UR']]) + 14 * bk): bl = np.maximum(bl, np.exp(-(((XX - X0) / 46 / bk) ** 2 + ((YY - by) / 20 / bk) ** 2) * 1.5))
        if mono:   # manga blush = short slanted strokes
            hs = np.zeros((H, W), np.float32)
            for X0 in (np.mean([p[0] for p in c['UL']]) - 6, np.mean([p[0] for p in c['UR']]) + 6):
                for q in range(-3, 4): hs = np.maximum(hs, stroke([(X0 + q * 11 + 5, by - 9), (X0 + q * 11 - 5, by + 9)], 2.0, .5))
            bl = hs * .8; bc = [70, 66, 68]
        add('blush', np.ones((H, W, 3), np.float32) * np.array(bc, np.float32), bl * (.62 if not mono else 1) * ndi.grey_erosion(face, size=(5, 5)))
    # eyes
    for i, (s, (U, Q)) in enumerate(zip('LR', lids)):
        up = np.interp(XX[0], [p[0] for p in U], [p[1] for p in U]); d = YY - up[None, :]; w0, w1, d0, d1 = c['white']; sh = (1 - ss(d0, d1, d))[..., None]
        add('white' + s, np.ones((H, W, 3), np.float32) * np.array(w0, np.float32) * (1 - sh) + np.array(w1, np.float32) * sh, poly([(x, y - 14) for x, y in U] + Q[::-1], .7) * np.maximum(poly([(x, y - 1.5) for x, y in U] + Q[::-1], .6), ndi.grey_erosion(lashes[i], size=(3, 3))))
        ex, ey, rx, ry = iris[i]; e = (np.abs((XX - ex) / rx) ** 2.15 + np.abs((YY - ey) / ry) ** 2.15) ** (1 / 2.15); ic = CE.copy(); shade = blur(((op[i] > .9) & (lashes[i] < .05)).astype(np.float32), .8)
        rimdark = (e > .82) & (e < 1.0) & (op[i] > .97) & (le < 130) & (lashes[i] < .05); edge = np.median(CE[rimdark], 0) if rimdark.sum() > 20 else np.array([40, 20, 20], np.float32)
        bad = (e < 1.06) & ((op[i] < .9) | (lashes[i] > .08) | (d < 2.2)) | (e > .97); j = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True); ic = np.where(bad[..., None], ic[j[0], j[1]], ic)
        td = c.get('topShade', .55); t = ((1 - ss(ey - ry * .55, ey - ry * .1, YY)) * td * (op[i] < .9))[..., None]; ic = ic * (1 - t) + edge * t; rim = ss(.86, .97, e)[..., None] * .92; ic = ic * (1 - rim) + edge * rim; add('iris' + s, ic, 1 - ss(.975, 1.03, e))
        q = lashes[i]; so = (q > .85).astype(np.float32); f = blur(CE * so[..., None], 2.2) / np.maximum(blur(so, 2.2), 1e-3)[..., None]; j = ndi.distance_transform_edt(blur(so, 2.2) < .02, return_distances=False, return_indices=True); f = f[j[0], j[1]]; k = ss(.6, .95, q)[..., None]; add('lash' + s, CE * k + f * (1 - k), q)
        br = rect(c['brow'][i], 1); a = ss(8, 34, blur(lum(base) - le, .5)) * br * (1 - np.clip(blur(q, 1) * 2, 0, 1)); lb, n = ndi.label(a > .5); sz = ndi.sum(a, lb, range(1, n + 1)); bm = lb == 1 + int(np.argmax(sz)); bm = ndi.binary_dilation(most(ndi.binary_opening(bm & (blur(le, .6) < skin * .62), np.ones((4, 3))))) if fine else bm; a = a * blur(ndi.binary_dilation(bm, iterations=2).astype(np.float32), .6).clip(0, 1); j = ndi.distance_transform_edt(a < .8, return_distances=False, return_indices=True); bc_ = np.where((a < .8)[..., None], blur(CE * (a >= .8)[..., None], 1.5) / np.maximum(blur((a >= .8).astype(np.float32), 1.5), 1e-3)[..., None], CE); bc_ = np.where((blur((a >= .8).astype(np.float32), 1.5) < .02)[..., None], CE[j[0], j[1]], bc_); add('brow' + s, bc_, a * (1 - c.get('browHair', .72) * np.clip(blur(aF, 1.2), 0, 1)))
        near = blur(ndi.binary_dilation((q > .12) | bm, iterations=2).astype(np.float32), .6); cr = ss(5, 20, diff) * rect(c['crease'][i], 2) * (1 - np.clip(near * 1.3, 0, 1)) * (1 - np.clip(blur(op[i], 1) * 3, 0, 1)) * (1 - ss(-6, -2, d))
        if fine: cr = cr * (1 - ss(.7, .86, le / skin))   # the drawn line only, not the shade under the brow
        if c.get('jawExact'):   # one clean fold: drop the loose dashes around it
            lb, n = ndi.label(cr > .25, np.ones((3, 3))); wd = [np.ptp(np.where(lb == k)[1]) for k in range(1, n + 1)]; cr = cr * (blur(ndi.binary_dilation(lb == 1 + int(np.argmax(wd)), iterations=2).astype(np.float32), .7) if n and max(wd) > (U[-1][0] - U[0][0]) * .25 else 0)
        add('crease' + s, CE, np.maximum(cr, 1e-4 + .012 * (np.abs(XX - ex) < 3) * (np.abs(YY - U[12][1] + 14) < 3)))
    # shadow of the fringe on the face
    q = aF * (YY < c['UL'][0][1] + 90); sh = np.zeros((H, W), np.float32)
    for ddx, dy in ((3, 6), (-3, 6), (0, 7)): sh = np.maximum(sh, ndi.shift(q, (dy, ddx), order=1))
    col, al = c['shade']; add('shade', np.ones((H, W, 3), np.float32) * np.array(col, np.float32), blur(sh, .8) * ndi.grey_erosion(face, size=(3, 3)) * al)
    # closed eyes, taken from the laughing drawing and straightened along their own arc
    G = g('laugh'); hm2 = cv2.dilate((aF > .35).astype(np.uint8), np.ones((3, 3))); LW, LH, MID = 480, 176, 96; got = {}
    if c.get('fit'): hm2 = cv2.dilate(((aF > .35) & (blur(np.abs(CF - G).max(2), .8) < 70)).astype(np.uint8), np.ones((2, 2)))   # long lashes may be drawn over the hair: keep them
    for i, s in enumerate('LR'):
        x0, y0, x1, y1 = c['laugh'][i]; C = G[y0:y1, x0:x1]; gg = C.mean(2); sk2 = float(np.median(gg[gg > np.percentile(gg, 55)])); dk = np.percentile(gg, 1.5); a = np.clip((sk2 - 10 - gg) / (sk2 - dk - 24), 0, 1); hr_ = hm2[y0:y1, x0:x1]
        if c.get('fit'):   # thin hair outlines are not lashes; where one crosses the lash, close the gap
            el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)); q = cv2.morphologyEx((a * (1 - hr_) > .5).astype(np.uint8), cv2.MORPH_OPEN, el(5)); q = cv2.morphologyEx(q, cv2.MORPH_CLOSE, el(9)); a = a * np.maximum(q * (a > .3), cv2.dilate(q, el(9)) * (1 - hr_)); a = np.where(q > 0, np.maximum(a, cv2.GaussianBlur(cv2.erode(q, el(3)).astype(np.float32), (0, 0), .8)), a)
        else: a = a * (1 - hr_)
        n, lb, st, ce = cv2.connectedComponentsWithStats((a > .5).astype(np.uint8), connectivity=8); b = max(range(1, n), key=lambda i: st[i, 4]); mm = lb == b; a = a * cv2.dilate(mm.astype(np.uint8), np.ones((3, 3)), iterations=2)
        xs = np.where(mm.any(0))[0]; xa, xb = xs[0], xs[-1]; lowp = np.array([np.where(mm[:, x])[0][-1] for x in xs], np.float32); w_ = np.ones(len(xs)); u = (xs - xa) / (xb - xa) * 2 - 1
        for _ in range(8): pf = np.polyfit(u, lowp, 3, w=w_); r = lowp - np.polyval(pf, u); w_ = np.where(r > 1, .12, np.where(r < -3, .3, 1))
        sc = (LW * .93) / (xb - xa); X = (np.arange(LW) - LW * .035) / sc + xa; U_ = np.clip((X - xa) / (xb - xa) * 2 - 1, -1, 1); bs = np.polyval(pf, U_); up = max(0, float(max(np.polyval(pf, u_) - np.where(mm[:, x])[0][0] for x, u_ in zip(xs, u))) * sc / (MID - 6) - 1) if c.get('fit') else 0; rw = np.arange(LH, dtype=float) - MID; rw = np.where(rw < 0, rw * (1 + up * (rw / MID) ** 2), rw)   # high lash tips are pressed down into the strip
        rw = rw / c.get('lidThin', 1)   # narrow eyes need a finer line than the laughing drawing has
        Yy = (rw[:, None] / sc + bs[None]).astype(np.float32); mx = np.repeat(X[None], LH, 0).astype(np.float32); A = cv2.remap(a.astype(np.float32), mx, Yy, cv2.INTER_CUBIC, borderValue=0).clip(0, 1); A = np.clip((cv2.GaussianBlur(A, (0, 0), 1.6) - .06) / .88, 0, 1)
        k = (mm & (a > .8)).astype(np.float32)[..., None]; num, den = cv2.GaussianBlur(C * k, (0, 0), 2.2), cv2.GaussianBlur(k[..., 0], (0, 0), 2.2)[..., None]; cl = np.where(den > .02, num / np.maximum(den, 1e-3), C[mm].mean(0)); cl = np.dstack([cv2.remap(cl[..., t].astype(np.float32), mx, Yy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for t in range(3)])
        if fine: A = A * (1 - ss(62, 100, lum(cl))) * np.interp(np.linspace(0, 1, LW), *(([0, .12, .8, .97], [.75, 1, 1, .35]) if s == 'L' else ([.03, .2, .88, 1], [.35, 1, 1, .75])))[None]   # no skin fold in the line, and a soft inner corner
        got[s] = Image.fromarray(np.dstack([cl, A * 255]).clip(0, 255).round().astype(np.uint8), 'RGBA'); rep['lid' + s] = [int(xa + x0), int(xb + x0)]
    if c.get('lidMirror'): a, b = c['lidMirror']; got[b] = got[a].transpose(Image.FLIP_LEFT_RIGHT)
    for s in 'LR': put(got[s], f'{out}/lid{s}.webp', quality=94, method=5, exact=True)
    li = np.median(CE[la > .9], 0); sx = lambda P: [[round(x + ox, 1), round(y + oy, 1)] for x, y in P]; eyes = {s: dict(U=sx(U), L=sx(Q), cx=round(iris[i][0] + ox, 2), cy=round(iris[i][1] + oy, 2), rx=iris[i][2], ry=iris[i][3]) for i, (s, (U, Q)) in enumerate(zip('LR', lids))}
    brow = {s: [round((c['brow'][i][0] + c['brow'][i][2]) / 2 + ox, 1), round((c['brow'][i][2] - c['brow'][i][0]) * .31, 1)] for i, s in enumerate('LR')}
    own = {k: c[k] for k in ('mouth', 'eyeScale', 'expr', 'turn', 'hairTint', 'fit') if k in c}
    if c.get('jawExact'):
        hp = CH[ndi.binary_erosion(aF > .97, iterations=3)]; hp = hp.reshape(-1, 3); u_ = (hp + 4) / np.linalg.norm(hp + 4, axis=1, keepdims=True); m_ = np.median(u_, 0); hp = hp[(u_ @ m_) / np.linalg.norm(m_) > .955]; hl = lum(hp);   # hair only: bows and hairpins have another colour
        q = lambda p0, p1: np.median(hp[(hl >= np.percentile(hl, p0)) & (hl <= np.percentile(hl, p1))], 0); own.setdefault('hairTint', [round(float(v), 2) for v in np.clip(np.sqrt((q(8, 22) + 4) / (q(45, 70) + 4)), .55, .96)])   # the far side falls into this hair's own shadow colour
        if not c.get('faceEffects'):
            own.setdefault('expr', {'sad': dict(AngleY=-5, AngleZ=-6, BrowY=.38, BrowA=1, BrowF=-.25, MouthForm=-.8, Eye=.88, EyeBallY=-.2, Cheek=.18, Dip=.18, Shoulder=.12)})
    head = dict(layers=L, line='rgb(%d,%d,%d)' % tuple(li), eyes=eyes, brow=brow, top=min(L['hair_top']['y'], L['hair_back']['y']) + 6, **own)
    if c.get('faceEffects'):
        for job in JOBS:
            job.result()
        face_effects(out, head)
    with open(f'{out}/head.json', 'w', encoding='utf-8') as file:
        json.dump(head, file, ensure_ascii=False)
    return rep

if __name__ == '__main__':
    OUT = os.path.abspath(sys.argv[2])
    if sys.argv[1] == '--effects-only':
        manifest = os.path.join(OUT, 'head.json')
        with open(manifest, encoding='utf-8') as file:
            head = json.load(file)
        face_effects(OUT, head)
        with open(manifest, 'w', encoding='utf-8') as file:
            json.dump(head, file, ensure_ascii=False)
    else:
        r = json.load(open(sys.argv[1], encoding='utf-8'))
        os.chdir(r.get('dir') or '.')
        print(r['id'], json.dumps(build(r['head'], OUT), ensure_ascii=False))
        for job in JOBS:
            job.result()
