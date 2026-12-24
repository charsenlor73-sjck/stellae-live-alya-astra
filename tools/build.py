"""Builds a character from its drawings and measurements.
   python -I tools/build.py work/<id>        recipe.json + drawings + profile.json  ->  characters/<id>/  and  work/<id>/<id>.stellae.zip"""
import json, os, shutil, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
T = os.path.dirname(os.path.abspath(__file__)); d = os.path.abspath(sys.argv[1]); p = json.load(open(d + '/profile.json', encoding='utf-8')); cid = p['id']; assert cid.replace('-', '').isalnum() and cid.islower(), 'id: small letters, digits and - only'
out = os.path.join(T, '..', 'characters', cid); look = p['looks'][0]['id']; os.makedirs(out, exist_ok=True); shutil.copy(d + '/profile.json', out); r = json.load(open(d + '/recipe.json')); r['dir'] = d; json.dump(r, open(d + '/.recipe.json', 'w'))
def run(*a):
    q = subprocess.run([sys.executable, '-I', *a], capture_output=True, text=True); print((q.stdout or '').strip()[-600:]); 
    if q.returncode: sys.exit(q.stderr[-1500:])
with ThreadPoolExecutor(2) as ex: list(ex.map(lambda a: run(*a), [(T + '/build_head.py', d + '/.recipe.json', out + '/head'), (T + '/build_body.py', d + '/.recipe.json', f'{out}/looks/{look}')]))
run(T + '/pack_character.py', out); j = json.load(open(out + '/character.json', encoding='utf-8')); f = {l['src'] for l in j['head']['back'] + j['head']['front'] + [l for k in j['looks'] for l in k['layers']]} | set(j['head']['lids'].values()) | {k['F']['map']['file'] for k in j['looks'] if k.get('F')}
with zipfile.ZipFile(f'{d}/{cid}.stellae.zip', 'w', zipfile.ZIP_STORED) as z:
    for n in ['character.json', *sorted(f)]: z.write(f'{out}/{n}', n)
print(f'characters/{cid} is ready. Pack: {d}/{cid}.stellae.zip ({os.path.getsize(f"{d}/{cid}.stellae.zip") / 1048576:.1f} MB)')
