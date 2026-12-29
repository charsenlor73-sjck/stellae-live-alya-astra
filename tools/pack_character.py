"""Merge everything the two builders wrote into one character.json that the player loads.
   python -I pack_character.py characters/<id> [--zip output.stellae.zip]
Reads profile.json (name, persona, voice, mouth ... written by hand), head/head.json and looks/<look>/body.json."""
import json, os, sys, zipfile
d = os.path.abspath(sys.argv[1]); rd = lambda p: json.load(open(os.path.join(d, p), encoding='utf-8')); pf = rd('profile.json'); hd = rd('head/head.json')
ORDER = ['ears', 'face', 'blush', 'blush_soft', 'blush_heavy', 'blush_lines', 'nose', 'whiteL', 'whiteR', 'irisL', 'irisR',
         'shade', 'creaseL', 'lashL', 'creaseR', 'lashR', 'eye_shadow', 'hair_sideL', 'hair_sideR',
         'earringL', 'earringR', 'hair_bangs', 'hair_top', 'browL', 'browR', 'sweat', 'pin', 'bunny']
def rescale(o, k, b):
    "a big head on a small body: the pictures keep the size they were drawn in, the numbers move onto the rig, where every head has the same height"
    X, Y, S = lambda v: round(637 + (v - 637) * k, 2), lambda v: round(v * k + b, 2), lambda v: round(v * k, 2); P = lambda p: [X(p[0]), Y(p[1]), *[S(v) for v in p[2:]]]
    def lay(l): return {**l, **{n: f(l[n]) for n, f in dict(x=X, y=Y, w=S, h=S, y0=Y, top=Y, len=S, c=P, root=P, el=P, hand=P).items() if n in l}}
    o['layers'] = {n: lay(l) for n, l in o['layers'].items()}
    if 'eyes' in o:
        o['eyes'] = {s: dict(U=[P(p) for p in e['U']], L=[P(p) for p in e['L']], cx=X(e['cx']), cy=Y(e['cy']), rx=S(e['rx']), ry=S(e['ry'])) for s, e in o['eyes'].items()}; o['brow'] = {s: [X(c), S(h)] for s, (c, h) in o['brow'].items()}; o['top'] = Y(o['top'])
        if 'eyeScale' in o: o['eyeScale'] = round(o['eyeScale'] * k, 3)
        m = o.get('mouth')
        if m: m.update(x=round(X(642.5 + m['x']) - 642.5, 2), y=round(Y(558 + m['y']) - 558, 2), **{n: round(m[n] * k, 3) for n in ('w', 'c', 'sm', 'up', 'big', 'tall', 'lw') if n in m})
    if 'F' in o:
        F = o['F']; F.update({n: Y(F[n]) for n in ('foot', 'hip', 'waist', 'hem')}); F['map'] = {**F['map'], 'x': X(F['map']['x']), 'y': Y(F['map']['y']), 'w': S(F['map']['w']), 'h': S(F['map']['h'])}
        for s in 'LR':
            if F.get(s): F[s] = {n: P(v) if isinstance(v, list) else v for n, v in F[s].items()}
        if 'fit' in F: F['fit'] = {n: round(v, 3) if n in ('k', 'lift') else S(v) if n in ('cw', 'shw') else Y(v) for n, v in F['fit'].items()}
        for l in o['layers'].values():
            if 'nk' in l: l['nk'] = [Y(l['nk'][0]), *[S(v) for v in l['nk'][1:]]]
    return o
if hd.get('fit'): hd = rescale(hd, *hd.pop('fit'))
# Profile ink is calibrated in rig pixels. Keep the original neutral stroke
# after fitting so the same measurements also survive a full rebuild.
if 'mouth' in pf.get('head', {}) and 'mouth' in hd:
    mouth = hd['mouth']
    rest = {k: mouth[k] for k in ('mid', 'end', 'lw') if k in mouth}
    pf['head']['mouth'] = {**mouth, 'rest': rest, **pf['head']['mouth']}
BEHIND = ['tail', 'wing', 'long']   # drawn behind the hair, in this order
L = hd.pop('layers'); lay = lambda k: dict(id=k, src=f'head/{k}.webp', **L[k])
head = dict(hd, **pf.pop('head', {}), back=[lay('hair_back')] if 'hair_back' in L else [], front=[lay(k) for k in ORDER if k in L], lids={s: f'head/{s}.webp' for s in ('lidL', 'lidR') if os.path.exists(f'{d}/head/{s}.webp')}); looks = []
for lk in pf.pop('looks'):
    p = 'looks/' + lk['id']; b = rd(p + '/body.json'); b = rescale(b, *b.pop('fit')) if b.get('fit') else b; ls = [dict(id=k, base='arm' if k.startswith('arm') else k if k in BEHIND else 'bodyF', src=f'{p}/{k}.webp', **v) for k, v in b['layers'].items()]; ls.sort(key=lambda l: 4 if l.get('front') else BEHIND.index(l['id']) if l['id'] in BEHIND else 5 if l['base'] == 'arm' and b.get('armsBehind') else 9)
    b['F']['map']['file'] = p + '/' + b['F']['map']['file']
    if 'fit' in b['F']: b['F']['fit']['wide'] = round(2 * max(max(637 - l['x'], l['x'] + l['w'] - 637) for k, l in L.items() if k in ('hair_top', 'hair_bangs')), 1)   # narrow screens step back until the whole head is in view
    looks.append(dict(lk, layers=ls, F=b['F']))
out = dict(format='stellae-character/1', **pf, head=head, looks=looks); json.dump(out, open(d + '/character.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(pf['id'], len(head['front']), 'head layers,', len(looks), 'looks,', round(sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(d) for f in fs) / 1048576, 2), 'MB')

if sys.argv[2:3] == ['--zip']:
    files = {l['src'] for l in head['back'] + head['front']}
    files.update(head['lids'].values())
    for look in looks:
        files.update(l['src'] for l in look['layers'])
        if look.get('F'):
            files.add(look['F']['map']['file'])
    with zipfile.ZipFile(sys.argv[3], 'w', zipfile.ZIP_STORED) as pack:
        for name in ['character.json', *sorted(files)]:
            pack.write(os.path.join(d, name), name)
    print(sys.argv[3], os.path.getsize(sys.argv[3]), 'bytes')
