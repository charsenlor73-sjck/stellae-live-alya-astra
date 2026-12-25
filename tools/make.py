"""One picture in, one living character out. Uses the Codex CLI for planning, drawing and checking.
   python -I tools/make.py picture.png --id alice2 --about "who this is, in a few words" """
import argparse, json, os, shutil, subprocess, sys, time
import numpy as np
from PIL import Image
T = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(T); t0 = time.time()
A = argparse.ArgumentParser(); A.add_argument('picture'); A.add_argument('--id', required=True); A.add_argument('--about', default='Invent a fitting personality.'); a = A.parse_args(); assert a.id.replace('-', '').isalnum() and a.id.islower(), '--id: small letters, digits and - only'
d = f'{ROOT}/work/{a.id}'; os.makedirs(d, exist_ok=True); say = lambda *x: print(f'[{int(time.time() - t0) // 60}:{int(time.time() - t0) % 60:02d}]', *x, flush=True)
def codex(prompt, name, *pics):
    with open(f'{d}/{name}.log', 'w') as f: subprocess.run(['codex', 'exec', '--disable', 'plugins', '--skip-git-repo-check', '-s', 'workspace-write', *[x for p in pics for x in ('-i', p)], '-'], input=prompt, text=True, stdout=f, stderr=f, cwd=d)
def run(*x):
    r = subprocess.run([sys.executable, '-I', *x], cwd=ROOT)
    if r.returncode: sys.exit('stopped')
if not any(os.path.exists(f'{d}/{n}.png') for n in ('art', 'full')):
    I = Image.open(a.picture).convert('RGB'); p = np.asarray(I).astype(int); g = (p[..., 1] - np.maximum(p[..., 0], p[..., 2])) > 90; rim = np.r_[g[:8].ravel(), g[:, :8].ravel(), g[:, -8:].ravel()].mean(); I.save(f'{d}/' + ('full.png' if rim > .97 and I.height >= 1500 and I.height > I.width * 1.3 else 'art.png'))
pic = f'{d}/full.png' if os.path.exists(f'{d}/full.png') else f'{d}/art.png'
if not (os.path.exists(d + '/plan.json') and os.path.exists(d + '/profile.json')):
    say('1/4 plan'); codex(f'Read {ROOT}/AGENTS.md and do only step 1 "Plan" for the attached picture. id: {a.id}. About the character: {a.about}\nWrite plan.json and profile.json into the current directory. Look at {ROOT}/characters/claude/profile.json for the shape and at the top of {ROOT}/src/brain.js for the allowed tags. Do not draw anything and do not change other files. Finally check that both files are valid JSON.', 'plan', pic)
    [json.load(open(f'{d}/{n}.json', encoding='utf-8')) for n in ('plan', 'profile')]
say('2/4 draw the layers'); run(T + '/draw.py', d)
say('3/4 measure'); run(T + '/measure.py', d)
if not os.path.exists(d + '/fix.json'):
    codex(f'Read step 3 "Measure" of {ROOT}/AGENTS.md. The attached pictures are check_face.png, check_hair.png and check_body.png in the current directory; the numbers at the edges are picture coordinates. recipe.json has the measured values. If a line or box is more than 3 px off, write only the corrected keys to fix.json. If everything is right, write {{}} to fix.json. Change nothing else. The pictures and recipe.json are all you need; do not read the source code.', 'check', *[f'{d}/check_{n}.png' for n in ('face', 'hair', 'body')])
    if os.path.exists(d + '/fix.json') and any(json.load(open(d + '/fix.json')).values()): run(T + '/measure.py', d)
say('4/4 build'); run(T + '/build.py', d); subprocess.run(['node', T + '/look.mjs', a.id], cwd=ROOT); say(f'done. Look at work/{a.id}/look.jpg, then run: node bridge/server.mjs')
