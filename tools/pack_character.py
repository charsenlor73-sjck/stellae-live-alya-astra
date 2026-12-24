"""Merge everything the two builders wrote into one character.json that the player loads.
   python -I pack_character.py characters/<id>
Reads profile.json (name, persona, voice, mouth ... written by hand), head/head.json and looks/<look>/body.json."""
import json, os, sys
d = os.path.abspath(sys.argv[1]); rd = lambda p: json.load(open(os.path.join(d, p), encoding='utf-8')); pf = rd('profile.json'); hd = rd('head/head.json')
ORDER = ['ears', 'face', 'blush', 'nose', 'whiteL', 'whiteR', 'irisL', 'irisR', 'creaseL', 'lashL', 'creaseR', 'lashR', 'shade', 'hair_sideL', 'hair_sideR', 'earringL', 'earringR', 'hair_bangs', 'hair_top', 'browL', 'browR', 'pin', 'bunny']
BEHIND = ['tail', 'wing', 'long']   # drawn behind the hair, in this order
L = hd.pop('layers'); lay = lambda k: dict(id=k, src=f'head/{k}.webp', **L[k])
head = dict(hd, **pf.pop('head', {}), back=[lay('hair_back')] if 'hair_back' in L else [], front=[lay(k) for k in ORDER if k in L], lids={s: f'head/{s}.webp' for s in ('lidL', 'lidR') if os.path.exists(f'{d}/head/{s}.webp')}); looks = []
for lk in pf.pop('looks'):
    p = 'looks/' + lk['id']; b = rd(p + '/body.json'); ls = [dict(id=k, base='arm' if k.startswith('arm') else k if k in BEHIND else 'bodyF', src=f'{p}/{k}.webp', **v) for k, v in b['layers'].items()]; ls.sort(key=lambda l: BEHIND.index(l['id']) if l['id'] in BEHIND else 5 if l['base'] == 'arm' and b.get('armsBehind') else 9)
    b['F']['map']['file'] = p + '/' + b['F']['map']['file']; looks.append(dict(lk, layers=ls, F=b['F']))
out = dict(format='stellae-character/1', **pf, head=head, looks=looks); json.dump(out, open(d + '/character.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(pf['id'], len(head['front']), 'head layers,', len(looks), 'looks,', round(sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(d) for f in fs) / 1048576, 2), 'MB')
