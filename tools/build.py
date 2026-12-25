"""Builds a character from its drawings and measurements.
   python -I tools/build.py work/<id>        recipe.json + drawings + profile.json  ->  characters/<id>/  and  work/<id>/<id>.stellae.zip"""
import json, os, shutil, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
T = os.path.dirname(os.path.abspath(__file__)); d = os.path.abspath(sys.argv[1]); p = json.load(open(d + '/profile.json', encoding='utf-8')); cid = p['id']; assert cid.replace('-', '').isalnum() and cid.islower(), 'id: small letters, digits and - only'
out = os.path.join(T, '..', 'characters', cid); look = p['looks'][0]['id']; os.makedirs(out, exist_ok=True); shutil.copy(d + '/profile.json', out); r = json.load(open(d + '/recipe.json')); r['dir'] = d; json.dump(r, open(d + '/.recipe.json', 'w'))
def run(*a):
    q = subprocess.run([sys.executable, '-I', *a], capture_output=True, text=True); print((q.stdout or '').strip()); 
    if q.returncode: sys.exit(q.stderr[-1500:])
with ThreadPoolExecutor(2) as ex: list(ex.map(lambda a: run(*a), [(T + '/build_head.py', d + '/.recipe.json', out + '/head'), (T + '/build_body.py', d + '/.recipe.json', f'{out}/looks/{look}')]))
def join_hair():
    """The sharp hair near the head goes over into the long hair behind it. Both are drawings of the same hair, but no strand lies exactly on the other,
    so a soft fade leaves ghosts. Find the best cut instead (max flow): through gaps, or where both drawings look alike, never through a strand that has nothing behind it."""
    import numpy as np; from PIL import Image; from scipy import ndimage as ndi; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import maximum_flow, breadth_first_order
    hb, lb = json.load(open(out + '/head/head.json'))['layers'].get('hair_back'), json.load(open(f'{out}/looks/{look}/body.json'))['layers'].get('long'); fade = r['head'].get('backFade')
    if not (hb and lb and fade): return
    q = 4; I = Image.open(out + '/head/hair_back.webp').convert('RGBA'); L = Image.new('RGBA', I.size); L.paste(Image.open(f'{out}/looks/{look}/long.webp').convert('RGBA').resize((round(lb['w']), round(lb['h'])), Image.LANCZOS), (round(lb['x'] - hb['x']), round(lb['y'] - hb['y']))); W, H = I.width // q, I.height // q
    small = lambda m: np.asarray(m.convert('RGBa').resize((W, H), Image.BOX), np.float32); a, b = small(I), small(L); aH, aL = a[..., 3] / 255, b[..., 3] / 255; dif = np.abs(a[..., :3] / np.maximum(aH, .05)[..., None] - b[..., :3] / np.maximum(aL, .05)[..., None]).mean(2)
    ox, oy = r['head']['off']; bw, bh = Image.open(f"{d}/{r['head'].get('bust', 'bust.png')}").size; y, x = np.mgrid[:H, :W] * q + q / 2; y += hb['y']; x += hb['x']
    cost = 1 + aH * ((1 - aL) * 500 + aL * (5 + np.minimum(dif, 90))); keep = (y < fade[0] - 200) & (np.abs(x - 637) < 300); drop = (y > min(fade[1], bh + oy) - 12) | (((x < ox + 14) | (x > ox + bw - 14)) & ~keep)
    n = W * H; id_ = np.arange(n).reshape(H, W); e = []
    for u, v, cu, cv_ in ((id_[:, :-1], id_[:, 1:], cost[:, :-1], cost[:, 1:]), (id_[:-1], id_[1:], cost[:-1], cost[1:])): w = np.maximum(cu, cv_).astype(np.int32).ravel(); e += [(u.ravel(), v.ravel(), w), (v.ravel(), u.ravel(), w)]
    big = 10 ** 6; k, t = id_[keep], id_[drop]; e += [(np.full(len(k), n), k, np.full(len(k), big)), (t, np.full(len(t), n + 1), np.full(len(t), big))]; G = coo_matrix((np.concatenate([w for *_, w in e]).astype(np.int32), (np.concatenate([u for u, *_ in e]), np.concatenate([v for _, v, _ in e]))), (n + 2, n + 2)).tocsr(); R = G - maximum_flow(G, n, n + 1).flow; R.data[R.data < 0] = 0; R.eliminate_zeros(); side = np.zeros(n + 2, bool); side[breadth_first_order(R, n, return_predecessors=False)] = True; m = side[:n].reshape(H, W)
    m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize(I.size, Image.BICUBIC), np.float32) / 255; P = np.asarray(I).copy(); aLf = ndi.minimum_filter(np.asarray(L.getchannel('A'), np.float32) / 255, 5); soft, hard = ndi.gaussian_filter(m, 7), np.clip((ndi.gaussian_filter(m, 2) - .5) * 3 + .5, 0, 1); m = soft * aLf + hard * (1 - aLf); P[..., 3] = (P[..., 3] * m).astype(np.uint8); Image.fromarray(P, 'RGBA').save(out + '/head/hair_back.webp', quality=93, method=5, exact=True)
join_hair(); run(T + '/pack_character.py', out); j = json.load(open(out + '/character.json', encoding='utf-8')); f = {l['src'] for l in j['head']['back'] + j['head']['front'] + [l for k in j['looks'] for l in k['layers']]} | set(j['head']['lids'].values()) | {k['F']['map']['file'] for k in j['looks'] if k.get('F')}
with zipfile.ZipFile(f'{d}/{cid}.stellae.zip', 'w', zipfile.ZIP_STORED) as z:
    for n in ['character.json', *sorted(f)]: z.write(f'{out}/{n}', n)
print(f'characters/{cid} is ready. Pack: {d}/{cid}.stellae.zip ({os.path.getsize(f"{d}/{cid}.stellae.zip") / 1048576:.1f} MB)')
