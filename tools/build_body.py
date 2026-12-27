"""Body builder: one full-body drawing + one sharp bust -> a body that works from head-to-toe down to a close-up.
   python -I build_body.py recipe.json out_dir
The bust layer is sharp and stops below the chest; the full layer continues from there.
Arms become layers of their own. Whatever they covered is taken from the pose drawings, where that arm is out of the way.
weights.png says how much each spot of the body moves as cloth (blue); red and green are only used for an arm that could not be separated."""
import cv2, json, sys, os, numpy as np
from scipy import ndimage as ndi
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
POOL, JOBS = ThreadPoolExecutor(6), []
def put(im, path, **k): JOBS.append(POOL.submit(im.save, path, **k))   # writing the pictures takes longest: do several at once
W = H = 1254
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
gray = lambda I: cv2.cvtColor(I.clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
def rd(p): I = cv2.imread(p); assert I is not None, 'missing image: ' + p; return cv2.cvtColor(I, cv2.COLOR_BGR2RGB).astype(np.float32)
def edges(C, a):
    """Clean cut-out edges: smooth the edge colour (no dotted outlines), then limit green to what the nearest solid colour has.
    If the edge is a different material than that neighbour (pale strand over dark hair), fall back to a neutral limit."""
    C = C.clip(0, 255); w = np.clip((a - .3) / .65, 0, 1) ** 2; q = blur(w, 1.1); S_ = blur(C * w[..., None], 1.1) / np.maximum(q, 1e-3)[..., None]; k = (ss(.90, .99, a) + (q < .02)).clip(0, 1)[..., None]; C = S_ * (1 - k) + C * k
    so = (ndi.minimum_filter(a, 3) > .97).astype(np.float32); d, i = ndi.distance_transform_edt(so < .5, return_indices=True); N = blur(C * so[..., None], 1.5) / np.maximum(blur(so, 1.5), 1e-3)[..., None]; N = N[i[0], i[1]]; hue = lambda I: np.log((I[..., 2] + 10) / (I[..., 0] + 10)); sim = np.exp(-np.abs(hue(C) - hue(N)) / .3)
    lim = np.maximum(C[..., 0], C[..., 2]) * (N[..., 1] / np.maximum(np.maximum(N[..., 0], N[..., 2]), 8) + .02) * sim + (C[..., 0] + C[..., 2]) / 2 * (1 - sim); e = np.clip(1 - (ndi.minimum_filter(a, 9) - .9) / .08, 0, 1); C = C.copy(); C[..., 1] = C[..., 1] * (1 - e) + np.minimum(C[..., 1], lim) * e
    i = ndi.distance_transform_edt(a < .12, return_distances=False, return_indices=True); return np.where((a < .12)[..., None], C[i[0], i[1]], C)
def degreen(C, a, how):
    """Take leftover green-screen light out of a part. 'lilac': nothing on it is green or yellow. 'hair': learn how green this hair is at each brightness and allow no more. 'body': green may not be the strongest colour."""
    if not how: return C
    m = np.maximum(C[..., 0], C[..., 2]); C = C.copy()
    if how == 'lilac': cap = (C[..., 0] + C[..., 2]) / 2 + 1
    elif how == 'body': cap = m * .985
    else:
        so = ndi.binary_erosion(a > .97, iterations=5); b = (m / 16).astype(int).clip(0, 15); r = C[..., 1] / np.maximum(m, 1); q = np.array([np.percentile(r[so & (b == i)], 88) if (so & (b == i)).sum() > 200 else np.nan for i in range(16)]); ok = ~np.isnan(q)
        if ok.sum() < 3: return C
        cap = np.interp(m, (np.arange(16)[ok] + .5) * 16, np.minimum(q[ok], .99) + .012) * m; cap = np.maximum(cap, (C[..., 0] + C[..., 2]) / 2)   # white highlights are not green
    C[..., 1] = np.minimum(C[..., 1], cap); return C
def key(I):
    bg = np.array([np.median(np.r_[I[:24, :24, i].ravel(), I[:24, -24:, i].ravel()]) for i in range(3)], np.float32); ex = I[..., 1] - np.maximum(I[..., 0], I[..., 2])
    a = np.clip((1 - np.clip(ex / (bg[1] - max(bg[0], bg[2])), 0, 1) - .10) / .82, 0, 1); lab, n = ndi.label(a > .3); sz = ndi.sum(a, lab, range(1, n + 1)); a = a * ndi.binary_dilation(np.isin(lab, 1 + np.where(np.array(sz) > 200)[0]), iterations=2)
    F = ((I - (1 - a[..., None]) * bg) / np.maximum(a[..., None], .12)).clip(0, 255); return edges(np.where(a[..., None] > .97, I, F), a), a.astype(np.float32)
def similar(A, B, ma=None, mb=None, tol=3.0):
    d = cv2.SIFT_create(9000, contrastThreshold=.012); ka, da = d.detectAndCompute(gray(A), ma); kb, db = d.detectAndCompute(gray(B), mb)
    q = [u[0] for u in cv2.BFMatcher().knnMatch(da, db, k=2) if len(u) == 2 and u[0].distance < .8 * u[1].distance] if da is not None and db is not None and len(kb) > 1 else []
    best = {}
    for u in q:   # one partner each: long hair repeats itself, and many points landing on one spot would shrink the picture to a dot
        k = tuple(np.round(kb[u.trainIdx].pt)); best[k] = u if k not in best or u.distance < best[k].distance else best[k]
    q = list(best.values())
    if len(q) < 4: return None, 0, len(q)
    T, ok = cv2.estimateAffinePartial2D(np.float32([ka[u.queryIdx].pt for u in q]), np.float32([kb[u.trainIdx].pt for u in q]), method=cv2.RANSAC, ransacReprojThreshold=tol, maxIters=20000); return T, int(ok.sum()), len(q)
def fit(A, B, lo=.6, hi=2.4):   # where does the small picture A sit in B? Try sizes coarsely, then finely, on the torso (no hair to repeat itself)
    fg = lambda I: np.where((np.abs(I - I[2, 2]).max(2) > 60).any(1))[0]; ya = int(fg(A).min()); need = int((B.shape[0] - fg(B).min()) * .8)
    def scan(D, ks):
        b = cv2.resize(B, None, fx=1 / D, fy=1 / D, interpolation=cv2.INTER_AREA).clip(0, 255).astype(np.uint8); best = (-2,)
        for k in ks:
            a = cv2.resize(A, None, fx=k / D, fy=k / D, interpolation=cv2.INTER_AREA).clip(0, 255).astype(np.uint8); y0 = int(ya * k / D) + 2; x0 = max(0, (a.shape[1] - int(b.shape[1] * .75)) // 2); t = a[y0:y0 + int(need / D), x0:a.shape[1] - x0]
            _, v, _, l = cv2.minMaxLoc(cv2.matchTemplate(b, t, cv2.TM_CCOEFF_NORMED)); best = max(best, (v, k, (l[0] - x0) * D, (l[1] - y0) * D))
        return best
    k = scan(6, np.geomspace(lo, hi, 70))[1]; k = scan(2, k * np.linspace(.97, 1.03, 13))[1]; return scan(1, k * np.linspace(.996, 1.004, 5))
def drift(I, B, m, w, h, tol):   # small shift between two drawings of the same thing. An arm in a new pose has nothing to match, so leave it alone
    T, n, q = similar(I, B, m, m, tol); E_ = np.array([[0, w, 0, w], [0, 0, h, h], [1, 1, 1, 1]], float); d = np.abs(T @ E_ - E_[:2]).max() if T is not None else 999
    return (T, [n, q, round(float(d), 1)]) if n >= 16 and d < 30 else (np.eye(2, 3), [n, q, 'as drawn'])
grid_y, grid_x = np.mgrid[0:H, 0:W].astype(np.float32)

def arm_poses(c):
    """Look for optional isolated arms beside full.png, even with an older measured recipe."""
    poses = {name: dict(pose) for name, pose in c.get('poses', {}).items()}
    for name, side, file in (
        ('point', 'L', 'point_arm.png'), ('ojou', 'L', 'ojou_arm.png'),
        ('cover', 'L', 'cover_arm.png'), ('guardL', 'L', 'guard_armL.png'),
        ('guardR', 'R', 'guard_armR.png'),
    ):
        path = os.path.join(os.path.dirname(c['full']), file)
        if os.path.isfile(path):
            poses.setdefault(name, dict(arm=path, side=side, **c.get('poseFit', {}).get(name, {})))
    return poses

def forearm_region(shoulder, elbow, hand, span):
    """Bisect a folded elbow for a default front pass. A traced polygon can refine it."""
    unit = lambda v: v / max(np.linalg.norm(v), 1e-6)
    normal = unit(unit(hand - elbow) - unit(shoulder - elbow))
    tangent = np.array([-normal[1], normal[0]]) * span
    ahead = normal * span
    return [elbow - tangent, elbow + tangent, elbow + tangent + ahead, elbow - tangent + ahead]

def build(c, out):
    os.makedirs(out, exist_ok=True); full, bare, bust = rd(c['full']), rd(c['bare']), rd(c['bust']); mono = c.get('mono', False); h0, w0 = full.shape[:2]; rep = {}; off = c.get('off', [0, 0]); un = c.get('unit', 1); chy = c.get('chin', 640)   # un: size of the body next to the head (1 = usual, small for a big head on a small body)
    m = np.zeros((h0, w0), np.uint8); m[int(h0 * .24):] = 255; T, n, q = similar(bare, full, m, m, 2.0); rep['headless'] = [n, q, round(float(np.hypot(T[0, 0], T[1, 0])), 4)]; bare = cv2.warpAffine(bare, T, (w0, h0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    K = 3.0; T, n, q = similar(cv2.resize(full[:int(h0 * .45)], None, fx=K, fy=K, interpolation=cv2.INTER_CUBIC), bust, tol=c.get('tol', 7.0)); s = float(np.hypot(T[0, 0], T[1, 0])) * K; ang = float(np.degrees(np.arctan2(T[1, 0], T[0, 0]))); rep['bust'] = [n, q, round(s, 4), round(ang, 2)]
    if n < 100: v, k, tx, ty = fit(cv2.resize(bare[:int(h0 * .45)], None, fx=K, fy=K, interpolation=cv2.INTER_CUBIC), cv2.resize(rd(c['body']), (W, H), interpolation=cv2.INTER_AREA)); s, ang, T = float(k * K), 0.0, np.float32([[k, 0, tx], [0, k, ty]]); rep['bust'] += ['torso fit', round(v, 3), round(s, 4)]
    cs, sn = np.cos(np.radians(ang)), np.sin(np.radians(ang)); ctr = np.array([w0 / 2, h0 * .2]); Rm = np.array([[cs, -sn], [sn, cs]]); rot = lambda I: cv2.warpAffine(I, np.float32(np.c_[Rm, ctr - Rm @ ctr]), (w0, h0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); bare = rot(bare); M = np.array([[T[0, 0] * K, T[0, 1] * K, T[0, 2]], [T[1, 0] * K, T[1, 1] * K, T[1, 2]]]); o = M[:, :2] @ ctr + M[:, 2] - s * ctr + np.array(off)
    # the long hair belongs to the head, and the head has a scale of its own: find the face of the sharp bust in the full drawing
    s0, o0 = s, o
    if c.get('behind', {}).get('long') and rep['bust'][0] < 100:
        q_ = 4; cx_, top_, bot_ = 637 - off[0], 330 - off[1], 650 - off[1]; tp = cv2.resize(bust[max(0, top_):bot_, cx_ - 230:cx_ + 230], None, fx=1 / q_, fy=1 / q_, interpolation=cv2.INTER_AREA); fr_ = rot(full); best = (-9,)
        for k in np.arange(.70, 1.32, .02):
            U_ = cv2.resize(fr_[:int(h0 * .4)], None, fx=s * k / q_, fy=s * k / q_, interpolation=cv2.INTER_AREA)
            if U_.shape[0] < tp.shape[0] or U_.shape[1] < tp.shape[1]: continue
            _, v_, _, p_ = cv2.minMaxLoc(cv2.matchTemplate(U_, tp, cv2.TM_CCOEFF_NORMED)); best = max(best, (v_, k, p_[0] * q_, p_[1] * q_))
        if best[0] > .6: s0 = s * best[1]; o0 = np.array([637 - 230 - best[2], max(0, top_) + off[1] - best[3]], float); rep['head fit'] = [round(float(v), 2) for v in best]
    # sharp bust, on the rig's coordinates
    hC, ha = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
    if c.get('body'):
        C, a = key(cv2.resize(rd(c['body']), (W, H), interpolation=cv2.INTER_AREA)); Mo = np.float32([[1, 0, off[0]], [0, 1, off[1]]]); hC = cv2.warpAffine(C, Mo, (W, H), borderMode=cv2.BORDER_REPLICATE); ha = cv2.warpAffine(a, Mo, (W, H), borderValue=0)
    for p in c.get('pieces', []):
        im = Image.open(p['file']).convert('RGBA').resize((int(round(p['w'])), int(round(p['h']))), Image.LANCZOS); T_ = Image.new('RGBA', (W, H)); T_.paste(im, (int(round(p['x'])), int(round(p['y'])))); q = np.asarray(T_, np.float32); a = q[..., 3] / 255; hC = np.where(a[..., None] > .01, (q[..., :3] * a[..., None] + hC * (1 - a[..., None])), hC); ha = np.maximum(ha, a)
    lC, la = key(bare); bot0 = min(H, H + off[1]) - 8; cut = c.get('cut', min(1080, bot0 - 158))
    if not c.get('pieces') and rep['bust'][0] < 100:   # the two drawings differ in proportion: what counts is that they meet at the waist, so line them up there
        y0_, q_ = 780, 4; lay_ = lambda C, a, w_, h_: cv2.resize((C * a[..., None] + 128 * (1 - a[..., None])).astype(np.float32), (w_, h_), interpolation=cv2.INTER_AREA); tx0, tx1 = 637 - 210, 637 + 210; tp = hC[y0_:bot0, tx0:tx1], ha[y0_:bot0, tx0:tx1]; tp = lay_(*tp, (tx1 - tx0) // q_, (bot0 - y0_) // q_); best = (-9,)
        for k in np.arange(.80, 1.241, .02):
            gx, gy = np.meshgrid(np.arange(637 - 330, 637 + 330, q_, np.float32), np.arange(y0_ - 220, bot0 + 260, q_, np.float32)); mx_, my_ = [((g_ - np.float32(c_)) / (s * k) + np.float32((c_ - o_) / s)).astype(np.float32) for g_, c_, o_ in ((gx, 637., o[0]), (gy, 1000., o[1]))]; U_ = cv2.remap(cv2.GaussianBlur(lC * la[..., None] + 128 * (1 - la[..., None]), (0, 0), .8).astype(np.float32), mx_, my_, cv2.INTER_LINEAR, borderValue=(128, 128, 128)); r_ = cv2.matchTemplate(U_, tp, cv2.TM_CCOEFF_NORMED); _, v_, _, p_ = cv2.minMaxLoc(r_); v_ -= .25 * abs(k - 1)
            if v_ > best[0]: best = (v_, k, p_[0] * q_ + 637 - 330 - tx0, p_[1] * q_ + y0_ - 220 - y0_)
        if best[0] > .45: _, k, dx_, dy_ = best; o = np.array([637 - dx_ - (637 - o[0]) * k, 1000 - dy_ - (1000 - o[1]) * k]); s = s * k; rep['waist fit'] = [round(float(best[0]), 2), round(float(k), 2), int(dx_), int(dy_)]
    warp = lambda I, f=cv2.INTER_CUBIC: cv2.remap(I, ((grid_x - o[0]) / s).astype(np.float32), ((grid_y - o[1]) / s).astype(np.float32), f, borderValue=0); up, upa = warp(lC), warp(la, cv2.INTER_LINEAR); g0 = np.array([128, 128, 128], np.float32); P = lambda C, a: gray(blur(C * a[..., None] + g0 * (1 - a[..., None]), 2.2))
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(2); Fl = dis.calc(P(hC, ha), P(up, upa), None); w1 = ((ha > .5) & (upa > .5)) * ss(cut - 120, cut - 40, grid_y) * (grid_y < bot0); w = blur(w1.astype(np.float32), 18); Fx, Fy = [(blur((Fl[..., i] * w1).astype(np.float32), 18) / np.maximum(w, 1e-3) * np.clip(w * 4, 0, 1)).astype(np.float32) for i in (0, 1)]
    print('fit', rep, 'offset', o.round(1), la.shape, float(la.mean())) if os.environ.get('DEBUG') else None
    band = (grid_y > cut + 10) & (grid_y < bot0) & (ha > .5) & (upa > .5); rep['seam'] = [round(float(np.median(np.hypot(Fx, Fy)[band])), 1), round(float(np.percentile(np.hypot(Fx, Fy)[band], 95)), 1)]
    yy, xx = np.mgrid[0:h0, 0:w0].astype(np.float32); X, Y = (xx * s + o[0]).astype(np.float32), (yy * s + o[1]).astype(np.float32); bt = np.minimum(Y, bot0).astype(np.float32); fx, fy = [cv2.remap(f, X, bt, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for f in (Fx, Fy)]; dec = 1 - ss(bot0, bot0 + 420, Y); sx, sy = (xx + fx * dec / s).astype(np.float32), (yy + fy * dec / s).astype(np.float32); bend = lambda C, a: (cv2.remap(C, sx, sy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255), cv2.remap(a, sx, sy, cv2.INTER_LINEAR, borderValue=0).clip(0, 1)); lC, la = bend(lC, la)
    cm = (ha > .97) & (upa > .97) & (grid_y > cut + 20) & (grid_y < bot0); d = (hC - up)[cm]; tone = np.median(d, 0) if len(d) else np.zeros(3); rep['tone'] = [round(float(v), 1) for v in tone]; tn0 = lambda C: (C + tone * (1 - ss(1300, 2100, Y))[..., None]).clip(0, 255) if np.abs(tone).max() < 16 else C
    # the enlarged full drawing and the sharp bust can differ in skin tone: measure it on bare shoulders and bring the full drawing over
    skin = lambda C, a: (a > .8) & (C[..., 0] > 200) & (C[..., 0] - C[..., 2] > 5) & (C[..., 0] - C[..., 2] < 95) & (C[..., 1] > 135)
    sm = skin(blur(hC, 1), ha) & skin(blur(up, 1), upa) & (grid_y > 700) & (grid_y < 1000); sd_ = np.median((hC - up)[sm], 0) if sm.sum() > 3000 and not mono else np.zeros(3); sd_ = sd_ if np.abs(sd_).max() < 34 else np.zeros(3); rep['skin'] = [round(float(v), 1) for v in sd_]
    def tn(C):   # cloth takes the cloth difference, skin takes the skin difference
        w_ = blur(skin(blur(C, 1), np.ones(C.shape[:2])).astype(np.float32), 1.5)[..., None]; return (tn0(C) * (1 - w_) + (C + sd_) * w_).clip(0, 255).astype(np.float32)
    lC = tn(lC)
    # arms: outermost runs on each row while they are separate from the torso
    A = la > .5; rows = np.where(A.any(1))[0]; foot = int(rows.max()); cx = (637 - o[0]) / s; py = lambda y: int(round((y - o[1]) / s)); arm = np.zeros((2, h0, w0), bool); ends = [None, None]; tops = [None, None]; info = {}
    zone = [None, None]; T2, _, _ = similar(rd(c['bare']), full, m, m, 2.0); b0 = rd(c['bare']); m1 = np.zeros((h0, w0), np.uint8); m1[int(h0 * .12):] = 255; near = lambda M_, r: cv2.distanceTransform((~M_).astype(np.uint8), cv2.DIST_L2, 5) <= r; largest = lambda M_: (lambda lab, n: lab == 1 + int(np.argmax(ndi.sum(M_, lab, range(1, n + 1)))) if n else M_)(*ndi.label(M_))
    def lo(f, tag, stiff=False):   # another drawing of the same figure, brought onto the rig's coordinates
        I = rd(f); I = I if I.shape[:2] == (h0, w0) else cv2.resize(I, (w0, h0), interpolation=cv2.INTER_AREA); T, rep[tag] = drift(I, b0, m1, w0, h0, 2.0); I = cv2.warpAffine(I, T, (w0, h0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); I = rot(cv2.warpAffine(I, T2, (w0, h0), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)); return key(I) if stiff else bend(*key(I))   # stiff: an arm on its own is lined up by its edges later
    def hi(f, tag):
        I = cv2.resize(rd(f), (W, H), interpolation=cv2.INTER_AREA); b = cv2.resize(rd(c['body']), (W, H), interpolation=cv2.INTER_AREA); u = np.full((H, W), 255, np.uint8); T, rep[tag] = drift(I, b, u, W, H, 3.0); C, a = key(cv2.warpAffine(I, T, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)); Mo = np.float32([[1, 0, off[0]], [0, 1, off[1]]]); return cv2.warpAffine(C, Mo, (W, H), borderMode=cv2.BORDER_REPLICATE), cv2.warpAffine(a, Mo, (W, H), borderValue=0)
    # best case: the body without arms and the arms alone were drawn separately, so nothing has to be guessed
    sp = c.get('split')
    if sp:
        nC, nA = lo(sp['body'], 'noarm'); aC, aA = lo(sp['arms'], 'arms', True); hnC, hnA = hi(sp['bust'], 'bust noarm'); haC, haA = hi(sp['bustArms'], 'bust arms')
        half_ = [xx < cx, xx > cx]; lim = [aA * near(largest((aA > .5) & h_), 6) * h_ for h_ in half_]; hh = [grid_x < 637, grid_x > 637]; hlim = [haA * near(largest((haA > .5) & h_), 8) * h_ for h_ in hh]; zone = [v > .5 for v in lim]
        if c.get('armsBehind'):   # an arm that starts under a cape or a dress: nothing of its round top may stick out above the shoulder
            z_ = 1 - ss(c.get('shoulderY', 800) + 120 * un, c.get('shoulderY', 800) + 200 * un, grid_y); hlim = [v * (1 - z_ * (1 - blur(ndi.binary_erosion(ha > .5, iterations=2).astype(np.float32), .8))) for v in hlim]
        else:   # an arm in front of the body: its round top melts into the shoulder instead of ending in a line
            shy_ = c.get('shoulderY', 800); hlim = [v * (1 - (1 - ss(1, 30 * un, cv2.distanceTransform((v > .5).astype(np.uint8), cv2.DIST_L2, 5))) * blur((hnA > .9).astype(np.float32), 2) * (1 - ss(shy_ + 120 * un, shy_ + 220 * un, grid_y))) for v in hlim]
        for k, poly in c.get('over', {}).items():   # something on the body that hangs in front of an arm, such as a badge
            z = np.zeros((H, W), np.uint8); cv2.fillPoly(z, [np.int32(poly)], 1); i = 'LR'.index(k); hlim[i] = hlim[i] * (1 - blur(z.astype(np.float32), .8))
    for i, nm in enumerate('LR'):
        if c.get('arms', {}).get(nm): z = np.zeros((h0, w0), np.uint8); cv2.fillPoly(z, [np.int32(c['arms'][nm])], 1); zone[i] = z > 0
    for i in (0, 1):
        AA = A & zone[i] if zone[i] is not None else A
        if c.get('armDark') and zone[i] is not None:   # a dark glove in front of pale cloth: keep only the glove (and bare skin above it)
            g = blur(lC, .8).mean(2); k = AA & ((g < c['armDark'][0]) | (Y < c['armDark'][1])); lab, nn = ndi.label(ndi.binary_opening(k, iterations=1)); B_ = lab == 1 + int(np.argmax(ndi.sum(k, lab, range(1, nn + 1)))); AA = (ndi.binary_closing(B_, iterations=3) | (k & (ndi.distance_transform_edt(~B_) < 9))) & AA
        for y in range(py(c.get('armFrom', 960)), int(h0 * .66)):
            e = np.flatnonzero(np.diff(np.r_[0, AA[y].astype(int), 0])); runs = [(a, b) for a, b in zip(e[::2], e[1::2]) if b - a > 2]
            if not runs or (len(runs) < 2 and zone[i] is None): continue
            a, b = runs[0] if i == 0 else runs[-1]; mid = (a + b) / 2
            if zone[i] is None and (a <= cx <= b or abs(mid - cx) < 110 / s or b - a > 330 / s): continue
            if zone[i] is None and ends[i] is not None and (y - ends[i][1] > 14 or abs(mid - ends[i][0]) > 75 / s): continue
            arm[i, y, a:b] = True; ends[i] = (mid, y); tops[i] = tops[i] or (mid, y, a, b)
    for i, nm in enumerate('LR'):
        if tops[i] is None: info[nm] = None; continue
        dy = c.get('shoulderY', 800); xs = np.where(A[py(dy - 40 * un):py(dy)])[1]; edge = xs.min() if i == 0 else xs.max(); sg = 1 if i == 0 else -1; sh = c.get('sh' + nm); shx = edge + sg * 66 * un / s if not sh else (sh[0] - o[0]) / s; shy = py(dy) if not sh else (sh[1] - o[1]) / s; mx, my, a, b = tops[i]; in0, in1 = shx + sg * 46 * un / s, (b if i == 0 else a)
        for y in range(int(shy - 30 * un / s), my + 1):
            t = np.clip((y - shy) / max(1, my - shy), 0, 1); e = int(in0 * (1 - t) + in1 * t)
            if i == 0: arm[0, y, :max(e, 0)] |= A[y, :max(e, 0)]
            else: arm[1, y, e:] |= A[y, e:] & (zone[1][y, e:] if zone[1] is not None else True)
        hx, hy = ends[i]; ey = int(shy + (hy - shy) * .5); col = np.where(arm[i, ey])[0]; info[nm] = dict(sh=[round(shx * s + o[0], 1), round(shy * s + o[1], 1)], el=[round(float(col.mean()) * s + o[0], 1), round(ey * s + o[1], 1)], hand=[round(hx * s + o[0], 1), round(hy * s + o[1], 1)])
    # loose bits next to an arm (single fingers) belong to it, not to the body
    for i in (0, 1):
        if info['LR'[i]] is None: continue
        rest = A & ~arm[0] & ~arm[1]; lab, nn = ndi.label(rest, np.ones((3, 3))); sz = ndi.sum(rest, lab, range(1, nn + 1)); by = ndi.distance_transform_edt(~arm[i]) < 5
        for j in np.unique(lab[rest & by]): 
            if sz[j - 1] < 900: arm[i] |= lab == j
        hx = info['LR'[i]]['hand']; tip = A & ~arm[1 - i] & (np.hypot(X - hx[0], Y - hx[1]) < 190); big_ = ndi.binary_opening(A & ~arm[0] & ~arm[1], iterations=9); arm[i] |= tip & ~ndi.binary_dilation(big_, iterations=11)
    # poses: the same body with one arm redrawn. They also show us what is behind that arm.
    if sp: arm = np.array([(zone[i] & (la > .3)) | (zone[i] & near(A, 3)) for i in (0, 1)])
    P = {}
    poses = arm_poses(c)
    for pn, p in poses.items():
        C, al = lo(p.get('file') or p['arm'], 'pose ' + pn, bool(sp and not p.get('file')))
        P[pn] = (0 if p['side'] == 'L' else 1, tn(C), al)
    for pn, (sd, pC, pa) in P.items():   # Only a complete alternate body is evidence of uncovered cloth.
        if info['LR'[sd]] is None or c.get('armDark') or sp or not poses[pn].get('file'): continue
        v = ndi.binary_opening((la > .5) & (pa < .3) & ((xx < cx) if sd == 0 else (xx > cx)) & (Y > info['LR'[sd]]['sh'][1] + 120) & (Y < info['LR'[sd]]['hand'][1] + 260), iterations=1); arm[sd] |= ndi.binary_dilation(v, iterations=1) & A & near(arm[sd], 34)
    coC, coA = lC.copy(), la.copy(); free = [any(v[0] == i for v in P.values()) and info['LR'[i]] is not None for i in (0, 1)]; pose = {}; zoneA = np.zeros((h0, w0), np.float32)
    for pn, (sd, pC, pa) in P.items():
        if info['LR'[sd]] is None: continue
        p = poses[pn]; nf = info['LR'[sd]]; half = (xx < cx) if sd == 0 else (xx > cx)
        if p.get('arm'):   # the raised arm alone
            if p.get('file'):  # A recipe may supply both an alternate torso and an isolated arm.
                pC, pa = lo(p['arm'], 'arm ' + pn, bool(sp))
                pC = tn(pC)
            # Choose by shoulder side, then keep the whole connected hand across the centre line.
            labels, count = ndi.label(pa > .5)
            sizes = ndi.sum(half, labels, range(1, count + 1))
            if not count or not max(sizes): raise ValueError(f"No arm on side {p['side']} in {p['arm']}")
            new = labels == 1 + int(np.argmax(sizes))
            pa = pa * near(new, 6)
        tor = A & ~arm[sd]; sh = np.array([(nf['sh'][0] - o[0]) / s, (nf['sh'][1] - o[1]) / s]); dk = c.get('armDark'); over = ((np.abs(blur(pC, 1) - blur(lC, 1)).max(2) > 40) & (blur(pC, .8).mean(2) < dk[0])) if dk else False; new = new if p.get('arm') else largest(ndi.binary_opening((pa > .5) & (~tor | over) & half & ((blur(pC, .8).mean(2) < dk[0]) | (Y < dk[1]) if dk else True) & (Y < 2600) & ((yy < p['el'][1] + 14) if p.get('el') else True), iterations=1)); ys, xs = np.where(new)
        yb = np.sort(ys)[-max(10, len(ys) // 40):].mean(); el = np.array(p['el'], float) if p.get('el') else np.array([xs[ys > yb - 10].mean(), yb - 10]); 
        far = np.argmax(-(ys - el[1]) + np.abs(xs - sh[0]) * .8); hd = np.array([xs[far], ys[far]], float)
        if p.get('hand'): hd = np.array(p['hand'], float)
        if sp and not p.get('el'):   # with a wide sleeve the lowest point is the cuff, not the elbow: use the lengths of the hanging arm
            pt = lambda k: np.array([(nf[k][0] - o[0]) / s, (nf[k][1] - o[1]) / s]); r1, r2, D_ = np.hypot(*(pt('el') - sh)), np.hypot(*(pt('hand') - pt('el'))), hd - sh; dd = np.hypot(*D_); f_ = max(1., dd / (r1 + r2) * 1.02); r1, r2 = r1 * f_, r2 * f_; a_ = np.clip((r1 ** 2 - r2 ** 2 + dd ** 2) / (2 * dd), -r1, r1); u_ = D_ / dd; n_ = np.array([-u_[1], u_[0]]); n_ = n_ if n_[1] > 0 else -n_; e_ = sh + u_ * a_ + n_ * np.sqrt(max(0, r1 ** 2 - a_ ** 2)); el = e_ if np.hypot(*(e_ - el)) * s > 130 * un else el
        if pn in ('ojou', 'cover', 'guardL', 'guardR') and 'fore' not in p:
            p['fore'] = forearm_region(sh - p.get('offset', [0, 0]), el, hd, 2 * max(w0, h0))
        diff_ = (np.abs(blur(pC, 1.5) - blur(lC, 1.5)).max(2) > 46) & (pa > .5); up = (new | (near(arm[sd], 1) & (yy < el[1] + 5)) | (diff_ & half & (yy < el[1] + 8) & near(new | arm[sd], 12) & (yy > sh[1] + 20 / s))) & (pa > .05); up = largest(ndi.binary_closing(up, iterations=2) & (pa > .05)) if not p.get('arm') else near(new, 5); pose[pn] = dict(sd=sd, el=el, hd=hd, C=pC, a=pa * blur(up.astype(np.float32), .8).clip(0, 1), up=up)
    # a redrawn arm often comes back in a slightly different skin tone: bring it to the tone of the first drawing
    for pn, q in pose.items():
        a_, b_ = skin(lC, la) & near(arm[0] | arm[1], 6), skin(q['C'], q['a'])
        if mono or min(a_.sum(), b_.sum()) < 200: continue
        d_ = (np.median(lC[a_], 0) - np.median(q['C'][b_], 0)).clip(-34, 34); rep['skin ' + pn] = [round(float(v), 1) for v in d_]; q['C'] = (q['C'] + d_ * blur(near(b_, 2).astype(np.float32), 1.5)[..., None]).clip(0, 255)
    if sp:
        free = [info[k] is not None for k in 'LR']; u = near(arm[0] | arm[1], 9); z = blur(u.astype(np.float32), 2.5)[..., None]; coC = lC * (1 - z) + tn(nC) * z; coA = (la * (1 - z[..., 0]) + nA * z[..., 0]) * blur(near(nA > .3, 3).astype(np.float32), .8)
    for sd in (0, 1):
        if not free[sd] or sp: continue
        choices = [k for k in pose if pose[k]['sd'] == sd]
        bodies = [k for k in choices if poses[k].get('file')]
        pn = max(bodies or choices, key=lambda k: (near(arm[sd], 4) & ~near(pose[k]['up'], 3)).sum()); q = pose[pn]; tor = A & ~arm[sd]; z = near(arm[sd], c.get('swap', 4)) & (~tor | (near(arm[sd], c['swap']) if c.get('swap') else False)); hid = near(q['up'], 3); shy = info['LR'[sd]]['sh'][1]; keep = arm[sd] & near(tor, 5) & (Y < shy + 260); zf = blur((z | (near(arm[sd], 2))).astype(np.float32), .9).clip(0, 1); _, pC, pa = P[pn]
        if not bodies:  # A lone keyed arm gives no information about the hidden torso.
            zf *= near(arm[sd], 1)
        ra = np.where(hid, 0, pa); coC = coC * (1 - zf[..., None]) + pC * zf[..., None]; a1 = coA * (1 - zf) + ra * zf; coC = np.where(keep[..., None], lC, coC); coA = np.where(keep, la, a1); zoneA = np.maximum(zoneA, blur(near(arm[sd], 3).astype(np.float32), 1.5))
    # weights for what stays in the body: cloth, plus any arm that could not be separated
    wa = []
    for i in (0, 1):
        if free[i] or info['LR'[i]] is None: wa.append(np.zeros((h0, w0), np.float32)); continue
        di = ndi.distance_transform_edt(~arm[i]); do = ndi.distance_transform_edt(~(A & ~arm[i])); v = np.where(arm[i], 1, np.where(A, 0, np.clip(1 - di / (di + do + 1e-3), 0, 1) * (di < 40))); wa.append(blur((v * ss(info['LR'[i]]['sh'][1] - 70 * un, info['LR'[i]]['sh'][1] + 150 * un, Y)).astype(np.float32), 9 / s))
    at = lambda k, d: round(float(c[k + 'Px'] * s + o[1])) if c.get(k + 'Px') else c.get(k, d); waist, hip = at('waist', 1500), at('hip', 1900); legs = np.zeros((h0, w0), np.uint8)
    for p in c.get('legs', []): cv2.fillPoly(legs, [np.int32(p)], 1)
    hem = c.get('hem') or float((A & (legs == 0) & ~arm[0] & ~arm[1]).any(1).nonzero()[0].max() * s + o[1]); cl = np.clip(ndi.distance_transform_edt(legs == 0) * s / (150 * un), 0, 1) * ss(waist, waist + 260 * un, Y) * (1 - np.clip(wa[0] + wa[1], 0, 1)); cloth = blur(cl.astype(np.float32), 24 * un / s); mp = np.dstack([wa[0], wa[1], cloth]).clip(0, 1).astype(np.float32)
    Image.fromarray((cv2.resize(mp, (w0 // 8, h0 // 8), interpolation=cv2.INTER_AREA) * 255).round().astype(np.uint8), 'RGB').save(f'{out}/weights.png', optimize=True); mapd = dict(file='weights.png', x=round(float(o[0]), 2), y=round(float(o[1]), 2), w=round(w0 * s, 1), h=round(h0 * s, 1))
    def chin(C, YY_, XX_):   # shadow under the chin, only on skin
        sk = ((C[..., 0] > 205) & (C[..., 0] - C[..., 2] > 8) & (C[..., 0] - C[..., 2] < 95) & (C[..., 1] > 135)) if not mono else (C[..., 0] > 200); q = blur(sk.astype(np.float32), 1.2) * (1 - ss(chy - 2, chy + 60 * un, YY_)) * (np.abs(XX_ - 635) < 100); return C * (1 - q[..., None] * (1 - (np.array([.945, .80, .80], np.float32) if not mono else np.float32(.72))))
    def save(name, C, a, sc, of):
        if name == 'long':   # soft edges take the colour of the hair next to them, not a leftover of whatever was there
            i_ = ndi.distance_transform_edt(a < .97, return_distances=False, return_indices=True); e_ = (a < .97)[..., None]; N_ = C[i_[0], i_[1]]; C = np.where(e_ & ((C[..., 2:] - C[..., :1]) > (N_[..., 2:] - N_[..., :1]) + 18), N_, C)
        g = c.get('noGreen'); C = degreen(C, a, 'body' if g in ('hair', 'lilac-hair') and name not in ('long', 'tail', 'wing') else 'lilac' if g == 'lilac-hair' else g)
        if c.get('darkNeutral'): m_ = np.maximum(C[..., 0], C[..., 2]); C[..., 1] = np.minimum(C[..., 1], m_ * (1 - c['darkNeutral'] * (1 - ss(95, 150, m_))))   # olive cast on dark fabric
        if mono: C = C.mean(2, keepdims=True).repeat(3, 2)
        ys, xs = np.where(a > .012); x0, x1, y0, y1 = max(xs.min() - 3, 0), min(xs.max() + 4, a.shape[1]), max(ys.min() - 3, 0), min(ys.max() + 4, a.shape[0]); put(Image.fromarray(np.dstack([C, a * 255]).clip(0, 255).round().astype(np.uint8)[y0:y1, x0:x1], 'RGBA'), f'{out}/{name}.webp', quality=c.get('quality', 90), method=6, exact=True)
        return dict(x=round(float(x0 * sc + of[0]), 2), y=round(float(y0 * sc + of[1]), 2), w=round(float((x1 - x0) * sc), 2), h=round(float((y1 - y0) * sc), 2))
    # the neck continues up behind the jaw, so nothing opens when the head turns
    nw = int(37 * max(un, .7)); ny = np.where((ha[:, 637 - nw:637 + nw] > .97).all(1))[0].min() + 7; row = blur(hC[ny:ny + 5].mean(0)[None], 2)[0]; hC[480:ny] = row; ha[480:ny] = ha[ny]; ha[:480] = 0; ha = ha * ss(484, 500, grid_y)
    fade = 1 - ss(cut + 60, min(bot0 - 2, cut + 160), grid_y); hb = ha * fade; hcore = hb.copy()
    if sp:
        z = blur(near((hlim[0] + hlim[1]) > .3, 12).astype(np.float32), 3); nk_ = ss(chy, chy + 60 * un, grid_y); z = z * nk_; hbody = (hC * (1 - z[..., None]) + hnC * z[..., None], (ha * (1 - z) + hnA * z) * fade); hcore = hbody[1]
    layers = {}; armL = []
    lift = lambda I, f, X0, Y0, w_, h_: cv2.remap(I, ((np.arange(w_, dtype=np.float32)[None] + X0 - o[0]) / s).repeat(h_, 0).astype(np.float32), ((np.arange(h_, dtype=np.float32)[:, None] + Y0 - o[1]) / s).repeat(w_, 1).astype(np.float32), f, borderValue=0)
    for sd in (0, 1):
        if not free[sd]: continue
        nm = 'LR'[sd]; f32 = lambda M_: warp(M_.astype(np.float32), cv2.INTER_LINEAR); ar, to = f32(arm[sd]) > .5, f32(A & ~arm[sd]) > .5; mh = ndi.distance_transform_edt(~ar) < ndi.distance_transform_edt(~to); shy = info[nm]['sh'][1]; mh &= (grid_y > shy - 60 * un) & ((grid_x < 637 - 37 * un) if sd == 0 else (grid_x > 637 + 37 * un)); dt = ndi.distance_transform_edt(mh | (ha < .5)); lap = mh & (ndi.distance_transform_edt(~((ha > .5) & ~mh)) < np.where(grid_y < shy + 260, 14, 3)); hcore = hcore * (1 - blur((mh & ~lap).astype(np.float32), .8)) if not sp else hcore
        ys, xs = np.where(arm[sd]); X0, X1, Y0, Y1 = int(xs.min() * s + o[0]) - 40, int(xs.max() * s + o[0]) + 40, 560, int(ys.max() * s + o[1]) + 30; w_, h_ = X1 - X0, Y1 - Y0; C = lift(lC, cv2.INTER_CUBIC, X0, Y0, w_, h_).clip(0, 255); am = lift((near(arm[sd], 3) & ~(A & ~arm[sd])).astype(np.float32), cv2.INTER_LINEAR, X0, Y0, w_, h_); yy_ = (np.arange(h_)[:, None] + Y0).astype(np.float32); al = (lift(lim[sd].astype(np.float32), cv2.INTER_LINEAR, X0, Y0, w_, h_).clip(0, 1) if sp else lift(la, cv2.INTER_LINEAR, X0, Y0, w_, h_).clip(0, 1) * ss(.3, .7, blur(am, 1.5))) * (ss(cut + 45, cut + 62, yy_) if sp else ss(cut - 30, cut + 5, yy_)); C = lift(tn(aC), cv2.INTER_CUBIC, X0, Y0, w_, h_).clip(0, 255) if sp else C
        if sp:   # the arm may sit a little higher or lower on the full drawing: slide it until its cuff, band or elbow lies on the sharp one
            u0, u1 = cut - 190, cut + 30; e = np.where((hlim[sd][u0:u1] > .5).any(0))[0]
            if len(e) > 30:
                xa_, xb_ = e.min(), e.max() + 1; g_ = lambda C_, a_: blur((C_ * a_[..., None] + 128 * (1 - a_[..., None])).astype(np.float32), 2)[::2, ::2]; big_l = lift(lim[sd].astype(np.float32), cv2.INTER_LINEAR, xa_ - 130, u0 - 130, xb_ - xa_ + 260, u1 - u0 + 260); big_c = lift(tn(aC), cv2.INTER_CUBIC, xa_ - 130, u0 - 130, xb_ - xa_ + 260, u1 - u0 + 260).clip(0, 255); _, v_, _, p_ = cv2.minMaxLoc(cv2.matchTemplate(g_(big_c, big_l), g_(haC[u0:u1, xa_:xb_], hlim[sd][u0:u1, xa_:xb_]), cv2.TM_CCOEFF_NORMED)); rep['arm' + nm + ' slide'] = [round(float(v_), 2), 130 - p_[0] * 2, 130 - p_[1] * 2]
                if v_ > .55:
                    sdx, sdy = 130 - p_[0] * 2, 130 - p_[1] * 2; X0 += sdx; X1 += sdx; Y0 += sdy; Y1 += sdy; h_ = min(h_, 99999); info[nm]['hand'] = [round(info[nm]['hand'][0] + sdx, 1), round(info[nm]['hand'][1] + sdy, 1)]; info[nm]['el'] = [round(info[nm]['el'][0] + sdx, 1), round(info[nm]['el'][1] + sdy, 1)]; yy_ = (np.arange(h_)[:, None] + Y0).astype(np.float32); al = lift(lim[sd].astype(np.float32), cv2.INTER_LINEAR, X0 - sdx, Y0 - sdy, w_, h_).clip(0, 1) * ss(cut + 45, cut + 62, yy_)
                else: sdx = sdy = 0
            else: sdx = sdy = 0
        if sp:   # bend the soft lower arm so its two edges meet the sharp upper arm exactly
            ya, yb_ = cut + 60, min(bot0 - 4, cut + 160); eh, el_ = np.full((h_, 2), np.nan), np.full((h_, 2), np.nan); la_ = lift(lim[sd].astype(np.float32), cv2.INTER_LINEAR, X0 - sdx, Y0 - sdy, w_, h_)
            for y in range(cut - 30 - Y0, h_):
                e = np.where(la_[y] > .5)[0]; el_[y] = (e.min(), e.max()) if len(e) > 8 else np.nan
                if y + Y0 < yb_: e = np.where(hlim[sd][y + Y0] > .5)[0]; eh[y] = (e.min() - X0, e.max() - X0) if len(e) > 8 else np.nan
            r_ = np.arange(ya - Y0, yb_ - Y0); r_ = r_[~np.isnan(eh[r_] + el_[r_]).any(1)]
            if len(r_) > 30:
                f_ = [np.polyfit(r_, (eh - el_)[r_, k], 1) for k in (0, 1)]; yy1 = np.arange(h_).astype(np.float32); q_ = [np.polyval(f, np.clip(yy1, r_[0], r_[-1])) for f in f_]; rep['arm' + nm + ' join'] = [round(float(v[r_[len(r_) // 2]]), 1) for v in q_]
                if max(abs(v[r_]).max() for v in q_) < 130:
                    ok_ = ~np.isnan(el_[:, 0]); eL, eR = [ndi.gaussian_filter1d(np.interp(yy1, yy1[ok_], el_[ok_, k]), 6) for k in (0, 1)]; dk_ = 1 - ss(yb_ - Y0, yb_ - Y0 + 520, yy1); xx1 = np.arange(w_, dtype=np.float32)[None]; u_ = np.clip((xx1 - (eL + q_[0] * dk_)[:, None]) / np.maximum((eR + q_[1] * dk_ - eL - q_[0] * dk_)[:, None], 8), 0, 1); mx_ = (xx1 - dk_[:, None] * (q_[0][:, None] * (1 - u_) + q_[1][:, None] * u_)).astype(np.float32); my_ = np.repeat(yy1[:, None], w_, 1); C = cv2.remap(C, mx_, my_, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255); al = cv2.remap(al, mx_, my_, cv2.INTER_LINEAR, borderValue=0)
        H_ = np.zeros((h_, w_, 3), np.float32); hA = np.zeros((h_, w_), np.float32); x0, x1, y1 = max(0, X0), min(W, X1), min(H, Y1); H_[:y1 - Y0, x0 - X0:x1 - X0] = (haC if sp else hC)[Y0:y1, x0:x1]; hA[:y1 - Y0, x0 - X0:x1 - X0] = (hlim[sd] * fade if sp else hb * blur(mh.astype(np.float32), .9))[Y0:y1, x0:x1]; C = np.where(hA[..., None] > .003, H_ * hA[..., None] + C * (1 - hA[..., None]), C); al = hA + al * (1 - hA); armL.append((nm, C, al, (X0, Y0)))
    low = coA * np.maximum(ss(cut - 30, cut + 5, Y), zoneA * ss(700, 760, Y)); layers['body_full'] = save('body_full', lC if not any(free) else coC, low, s, o); layers['body_bust'] = save('body_bust', chin(hbody[0] if sp else hC, grid_y, grid_x), hcore, 1, (0, 0))
    for nm, C, al, of in armL:
        layer = dict(save('arm' + nm, C, al, 1, of), side=nm)
        if 'armFront' in c:  # hands over skirt, upper arms under puff sleeves
            y = c['armFront']
            layer['fore'] = [[0, y], [1, y], [1, 1], [0, 1]]
        layers['arm' + nm] = layer
    if sp and not c.get('armsBehind'):   # the raised arm starts at the same shoulder: where the dress or the chest lies over the resting arm, it lies over this one too
        for q in pose.values():
            q['a'] = q['a'] * (1 - blur((A & ~near(lim[q['sd']] > .4, 1) & (Y < info['LR'[q['sd']]]['sh'][1] + 270 * un)).astype(np.float32), 1.2))
            sy_ = info['LR'[q['sd']]]['sh'][1]; q['a'] = q['a'] * (1 - (1 - ss(1, 30 * un, cv2.distanceTransform((q['a'] > .5).astype(np.uint8), cv2.DIST_L2, 5) * s)) * blur((nA > .9).astype(np.float32), 1) * (1 - ss(sy_ + 120 * un, sy_ + 220 * un, Y)))
    if sp and c.get('armsBehind'):
        silhouette = blur(ndi.binary_erosion(A, iterations=1).astype(np.float32), .8)
        for pn, q in pose.items():
            shx, shy = info['LR'[q['sd']]]['sh']
            p = poses[pn]
            dx, dy = p.get('offset', [0, 0])
            shoulder = 1 - ss(190 * un, 250 * un, np.hypot(X + dx*s - shx, Y + dy*s - shy))
            # The hand can overlap the shoulder in projection. Only trim the upper arm.
            if p.get('fore'):
                fore = np.zeros_like(shoulder)
                cv2.fillPoly(fore, [np.int32(p['fore'])], 1)
                shoulder *= 1 - fore
            mask = np.float32([[1, 0, -dx], [0, 1, -dy]])
            q['a'] *= 1 - shoulder * (1 - cv2.warpAffine(silhouette, mask, (w0, h0)))
    for pn, q in pose.items():
        p = poses[pn]
        origin = o + np.array(p.get('offset', [0, 0])) * s
        layer = save('arm_' + pn, q['C'], q['a'], s, origin)
        joint = lambda pt: (pt * s + origin).round(1).tolist()
        layer.update(side='LR'[q['sd']], pose='guard' if pn in ('guardL', 'guardR') else pn,
                     el=joint(q['el']), hand=joint(q['hd']))
        # A bent forearm can lie in front of the face while its shoulder stays under
        # the sleeve. Store the boundary in texture space so rescaling is lossless.
        if p.get('fore'):
            uv = (np.array(p['fore']) * s + origin - [layer['x'], layer['y']]) / [layer['w'], layer['h']]
            layer['fore'] = uv.round(5).tolist()
        layers['arm_' + pn] = layer
    # things that hang behind the body: long hair, wings, a tail. Drawn enlarged from a crop of the full drawing.
    for kind, e in c.get('behind', {}).items():
        I, B_, cr = rd(e['file']), rd(e['from']), json.load(open(e['crop'])); u = np.full((H, W), 255, np.uint8); k0 = cr['side'] / W; Tx = np.eye(2, 3)
        if I.shape[:2] != (H, W): I = cv2.resize(I, (W, H), interpolation=cv2.INTER_AREA)
        T, n, q = similar(I, B_, u, u, 3.0); rep[kind] = [n, q]
        if T is not None and n > 25 and np.abs(T @ np.array([[0, W, 0], [0, 0, H], [1, 1, 1]], float) - np.array([[0, W, 0], [0, 0, H]], float)).max() < 60: Tx = T
        s_, o_ = (s0, o0) if kind == 'long' else (s, o); C, a = key(I); sc = s_ * k0; L_ = Rm @ Tx[:, :2]; t = (s_ * (Rm @ (np.array([cr['x'], cr['y']]) + k0 * Tx[:, 2]) + ctr - Rm @ ctr) + o_); org = t - 20 * sc; Mx = np.float32(np.c_[L_, (t - org) / sc]); sz = (W + 60, H + 60); C = cv2.warpAffine(C, Mx, sz, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 255); a = cv2.warpAffine(a, Mx, sz, borderValue=0)
        for z in e.get('drop', []): m_ = np.zeros(a.shape, np.uint8); cv2.fillPoly(m_, [np.int32((np.array(z) - org) / sc)], 1); a = a * (1 - m_)
        d_ = save(kind, C, a, sc, org); ys, xs = np.where(a > .5); X_, Y_ = xs * sc + org[0], ys * sc + org[1]
        if kind == 'long': d_['top'] = e.get('top', 330)
        else:
            r_ = e.get('root') or ([637, round(float(np.median(Y_[np.abs(X_ - 637) < 90])) if (np.abs(X_ - 637) < 90).any() else waist, 1)]); d_['root'] = r_; d_['len'] = round(float(np.hypot(X_ - r_[0], Y_ - r_[1]).max()), 1)
        if e.get('front'): d_['front'] = 1
        layers[kind] = d_
    for i, nm in enumerate('LR'):
        if info[nm]: info[nm]['free'] = bool(free[i])
    J = dict(layers=layers, F=dict(map=mapd, foot=round(foot * s + o[1], 1), hip=hip, waist=waist, hem=round(hem, 1), L=info['L'], R=info['R'])); J.update(armsBehind=True) if c.get('armsBehind') else None
    if c.get('fit'):   # own proportions: where neck, chest and shoulders are, and how far the body moves
        J['fit'] = c['fit']; q = lambda v: round(chy + v * un, 1); small = un < .8; J['F']['fit'] = dict(lift=-105 if small else 20, k=c.get('move', un * c['fit'][0] * 1.15 if small else 1), neck=q(60), top=q(220), chest=q(290), cw=190 * un, sh=q(540), shw=330 * un, half=round(waist + 90 * un), face=q(330) if small else 900); nk = [q(60), 88 * un, 98 * max(un, .62), 32 * max(un, .62)]
        for k in ('body_full', 'body_bust'): layers[k]['nk'] = nk
    json.dump(J, open(f'{out}/body.json', 'w'), ensure_ascii=False)
    return rep, J['F']['L'], J['F']['R']
if __name__ == '__main__':
    r = json.load(open(sys.argv[1], encoding='utf-8')); o = os.path.abspath(sys.argv[2]); os.chdir(r.get('dir') or '.'); print(r['id'], *[json.dumps(v, ensure_ascii=False) for v in build(r['body'], o)])
    [j.result() for j in JOBS]
