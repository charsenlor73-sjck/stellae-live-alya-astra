"""Draws the layers of a character from one full-body picture.
   python -I tools/draw.py work/<id>                 draw everything that is missing, using the Codex CLI's own image tool
   python -I tools/draw.py work/<id> --list          only write the prompts (work/<id>/prompts), for agents that draw themselves
   python -I tools/draw.py work/<id> --only front,laugh   (delete a bad picture first, then draw just that one again)
Needs work/<id>/full.png and work/<id>/plan.json (see AGENTS.md)."""
import json, os, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); TALL = 'Use the largest portrait size your image tool supports (1024x1536) at the highest quality. Do not enlarge a small picture to reach it.'; SQUARE = 'Canvas 1254x1254, square, highest quality.'
BG = 'The background is one flat green, #00FF00: no floor, no shadow, no text, no watermark. Nothing on the character is green.'; SAME = 'must match picture 1 point for point: same place, size, colours and lines. Do not move, scale or redesign anything.'
BASE = 'Edit picture 1. The canvas and framing stay exactly on top of picture 1.'
def jobs(p):
    aw = p.get('armwear') or ''; arm = f'hands and {aw}' if aw else 'hands'; behind = p.get('behind', {}); extra = ''.join(f', {behind[k]}' for k in ('wing', 'tail') if behind.get(k)); J = {}
    top = p['sleeves'] + ' stays on the body, complete' if p.get('armsBehind') else 'The shoulders end in a complete round curve of skin or cloth'; cover = 'Where clothes covered the top of the arm, paint the arm on, with its own sleeve if it wears one, up to a full round shoulder' if p.get('armsBehind') else 'The top is a full round shoulder'
    J['bare'] = (['full'], TALL, f'''Layer for an animated character: the whole body without the head. {BASE}
- Remove the head, face, ears, earrings, all hair (also behind and beside the body), everything worn on the head{extra}. These places become flat green.
- Paint the neck upward as a clean cylinder of skin with a flat top, up to where the chin was. No chin shadow.
- Complete the shoulders, arms, collar and clothes that were hidden by hair.
- Everything else (clothes, arms, hands, skirt, ribbons, legs, shoes) {SAME}
- No hair and no shadow of hair may remain.''')
    J['body_noarm'] = (['bare'], TALL, f'''Layer for an animated character: the body without arms. {BASE}
- Remove both arms: upper arm, elbow, forearm, {arm}. These places become flat green.
- {top}. No stump, no leftover arm or finger.
- Complete the clothes, skirt and sides of the body that the arms and hands were hiding.
- Everything else {SAME}''')
    J['body_arms'] = (['bare'], TALL, f'''Layer for an animated character: only the arms. {BASE}
- Keep only the two complete arms: from the shoulder, with upper arm, elbow, forearm, {arm}. {cover}.
- Everything else becomes flat green: neck, torso, clothes, skirt, ribbons, legs, shoes. No other colour between the fingers.
- The arms {SAME}''')
    for k, side, o, t in (('wave_arm', 'right', 'left', 'the upper arm hangs down and slightly outward, the elbow is bent at about the height of the waist in picture 2, the forearm goes up and outward, the open palm faces the viewer beside the shoulder with five relaxed fingers in a friendly wave; the fingertips stay below chin height'), ('talk_arm', 'left', 'right', 'the upper arm hangs down, the elbow is bent near the waist in picture 2, the forearm reaches outward to a height between waist and chest, the open palm faces up and a little toward the viewer as if presenting something; the whole hand is outside the body')):
        J[k] = (['body_arms', 'bare'], TALL, f'''Picture 1 is a layer with only the arms of a character. Picture 2 is the same character's body, only there to show where shoulders and waist are. {BASE}
- Remove the arm on the {o} side of the picture. It becomes flat green.
- Give the arm on the {side} side of the picture a new pose: the shoulder stays exactly where it is and keeps its size; {t}.
- Thickness, proportions, skin colour{' and ' + aw if aw else ''} match the same arm in picture 1. The hand keeps its size and has five correct fingers.
- Do not draw the body, clothes or anything else.''')
    J['bust'] = (['@template', 'full'], SQUARE, f'''Picture 1 is a layout template. Picture 2 is the design of the character to draw. Draw a high-resolution bust of the character in picture 2, framed like picture 1, square.
MUST MATCH PICTURE 1: size and place of the head, height of the chin, height and distance of the eyes, height of nose and mouth, place and width of the neck, height of the shoulders. Face straight to the viewer, head not tilted, both eyes open and looking at the viewer, closed mouth with a slight smile, arms hanging down, no hands in the picture, cut below the chest.
MUST MATCH PICTURE 2: face shape, eyes, eye colour, brows, hairstyle, hair colour, headwear, every detail of the clothes, and the drawing style with its thin coloured lines. Do not draw the girl of picture 1.
The character: {p['who']}
HAIR: long hair falls behind the shoulders and is cut off naturally by the edges of the picture. Only two short strands beside the face may lie in front. No hair over the eyes or the middle of the cheeks. The top of the head and everything on it is completely inside the picture.
Cleaner and finer than picture 2, as if its upper part had been drawn again at a larger size.{' Leave out ' + ' and '.join(k + 's' for k in ('wing', 'tail') if behind.get(k)) + '.' if extra else ''} Tasteful clothes, chest covered.''')
    if p.get('head'): J['bust'] = (['bust_from'], SQUARE, f'''Picture 1 is a character, enlarged from a smaller picture and therefore soft. Draw exactly the same picture again, sharp and clean, with fine smooth lines, as if it had been drawn at this size from the start. The canvas and framing stay exactly on top of picture 1.
- Head, face, eyes, brows, nose, mouth, hair, ornaments, neck, arms and clothes {SAME}{' The proportions are meant to be like this: a big head on a small body.' if p['head'].get('span', 1.45) < 1.8 else ' Keep the width of the neck and shoulders, the shape of the jaw and the size of the eyes exactly.'}
- The character: {p['who']}
- Both eyes open and looking at the viewer, closed mouth with a small smile.{' Leave out ' + ' and '.join(k + 's' for k in ('wing', 'tail') if behind.get(k)) + ': where they were, there is hair or flat green.' if extra else ''}
- The body is cut off by the bottom edge of the picture, as in picture 1.''')
    J['front'] = (['bust'], SQUARE, f'''Layer for an animated character: the front hair. {BASE} Keep only the hair in front of the face and what is worn on the head. Everything else becomes flat green.
- Keep: {p['front']}.
- Remove: face, eyes, brows, nose, mouth, neck, body, clothes, visible ears, and the long hair that comes out behind the neck and shoulders.
- The places of forehead, face and neck become clean flat green with no trace of skin.
- Every strand and ornament that stays {SAME}''')
    J['back'] = (['bust'], SQUARE, f'''Layer for an animated character: the hair at the back of the head. {BASE} Keep only the hair behind the head and shoulders.
- Remove the face, ears, fringe, the short strands in front beside the face, everything worn on the head, neck, body, arms and clothes.
- {'Complete the hair that was hidden by the face and neck: ' + p['backHair'] + '. Below that there is only flat green.' if p.get('backHair') else 'Complete the hair that was hidden: from the top of the head to the bottom edge it is one closed mass of hair with no person-shaped hole.'} The new inner part is a little darker than the outside. The top outline is slightly smaller than before, so it hides behind the front hair.
- Hair that was visible before {SAME}{'' if p.get('backHair') else ' It is cut off naturally by the edges of the picture.'}''')
    J['face'] = (['bust'], SQUARE, f'''Layer for an animated character: the face with its features. {BASE}
- Remove only the hair and everything worn on the head, so the complete face, forehead, ears and a smooth round bald scalp are visible.
- Eyes, lashes, eyelid folds, irises, brows, nose and mouth {SAME}
- Complete the parts of the brows and lashes that the fringe was hiding, natural and symmetrical.
- No hair shadow and no hair remains on the skin. Remove the clothes; keep the neck down to just above the collarbone.''')
    J['bustbody'] = (['bust'], SQUARE, f'''Layer for an animated character: the bust without the head. {BASE}
- Remove the head, face, ears, all hair (also behind the body) and everything worn on the head. Keep neck, body, arms and clothes.
- Paint the neck upward as a clean cylinder of skin with a flat top that ends above the old chin. No chin shadow.
- Complete the shoulders, arms, collar and clothes that hair was hiding. Everything that was visible {SAME}
- No hair and no shadow of hair may remain. The gaps between arms and body are flat green too.''')
    J['laugh'] = (['bust'], SQUARE, f'''Edit picture 1: the same character laughing happily. The eyes are fully closed, drawn as two arcs that curve upward, with clear lashes. The mouth is open in a big laugh. The brows are slightly raised. Head position, size, angle, face shape, hair, ornaments and clothes {SAME}''')
    J['bust_noarm'] = (['bustbody'], SQUARE, f'''Layer for an animated character: the bust without arms. {BASE}
- Remove both arms{' and ' + aw if aw else ''}. These places become flat green. {top}. No stump.
- Complete the clothes and sides of the body that the arms were hiding, down to the bottom edge of the picture.
- Everything else {SAME}''')
    J['bust_arms'] = (['bustbody'], SQUARE, f'''Layer for an animated character: only the arms of the bust. {BASE}
- Keep only the parts of the two arms that are inside the picture{', with ' + aw if aw else ''}. {cover}.
- Everything else becomes flat green: neck, torso and clothes.
- The arms {SAME}''')
    if p.get('head'): J['bust_arms'] = (['arms_from'], SQUARE, f'''Picture 1 is a layer with only the arms of a character, enlarged from a smaller picture and therefore soft. Draw exactly the same picture again, sharp and clean, with fine smooth lines, as if it had been drawn at this size from the start. {BASE}
- Both arms{' with ' + aw if aw else ''} {SAME} The rounded tops of the shoulders stay as they are.
- The arms are cut off by the edges of the picture, as in picture 1. Everything else stays flat green. Do not add the body, clothes, straps or capes.''')
    if behind.get('long'): J['long'] = (['long_from'], SQUARE, f'''Layer for an animated character: the long hair. {BASE}
- Keep only {behind['long']}: the hair at the back of the head and all long hair that falls behind the shoulders and spreads beside the body, down to the tips.
- Remove the face, fringe, short strands beside the face, headwear, neck, body, arms, clothes, legs{extra}. They become flat green.
- Complete the hair that was hidden by head, body and arms: one closed mass from the top of the head to the tips, with no person-shaped hole. Hidden inner hair is a little darker.
- Every visible strand {SAME}''')
    if behind.get('wing'): J['wing'] = (['wing_from'], SQUARE, f'''Layer for an animated character: the wings. {BASE}
- Keep only {behind['wing']}. Both are complete; paint the roots that were hidden by hair, shoulders and arms. They meet at the shoulder blades in the middle of the back.
- Everything else becomes flat green. The visible parts {SAME}''')
    if behind.get('tail'): J['tail'] = (['tail_from'], SQUARE, f'''Layer for an animated character: the tail. {BASE}
- Keep only {behind['tail']}, from the tip to the root. Paint the parts hidden by clothes, hair and arms. The root ends in the middle of the lower back, at the height of the top of the skirt.
- Everything else becomes flat green. The visible parts {SAME}''')
    return J
FULL = """Redraw the character in picture 1 as a clean full-body standing picture, ready to be animated.
Keep the design exactly: face, eyes, hairstyle, hair colour, clothes, colours, ornaments and drawing style. The character: {who}
- Whole figure from the top of the head to the soles, centred, filling the height with 3% of space above and below. If picture 1 shows only a part, design the rest to match.
- Standing straight, facing the viewer, head upright, both eyes open and looking at the viewer, closed mouth with a slight smile.
- Both arms hang down and clearly away from the body, so background shows between arm and body. Empty hands, five correct fingers. Legs slightly apart, shoes complete.
- Long hair falls behind the shoulders and spreads beside the body. Only two short strands beside the face. No hair over the chest or the arms."""
def crops(d, p):   # hair, wings and tail are redrawn from an enlarged crop, which keeps them sharp
    I = Image.open(f'{d}/full.png').convert('RGB'); a = np.asarray(I).astype(int); fg = ~((a[..., 1] - np.maximum(a[..., 0], a[..., 2])) > 60); ys = np.where(fg.any(1))[0]; h0, w0 = fg.shape; t, hgt = ys.min(), ys.max() - ys.min()
    if p.get('head'):   # a character with proportions of its own (a big head on a small body): the bust is redrawn from a crop instead of being fitted to the template
        cy = p['head']['chin']; side = int(min(w0, (cy - t) * p['head'].get('span', 1.45))); y0 = max(0, int(t - 10)); x0 = int(max(0, min(w0 - side, p['head'].get('x', w0 / 2) - side / 2))); I.crop((x0, y0, x0 + side, y0 + side)).resize((1254, 1254), Image.LANCZOS).save(f'{d}/bust_from.png'); json.dump(dict(x=x0, y=y0, side=side), open(f'{d}/bust.json', 'w'))
    for k, dflt in (('long', (0, .62)), ('wing', (0, .62)), ('tail', (.18, .86))):
        if not p.get('behind', {}).get(k): continue
        u, v = p.get('crop', {}).get(k, dflt); y0 = max(0, int(t - 14 + u * hgt)); side = int((v - u) * hgt + 30); side = side if k in p.get('crop', {}) else min(w0, side); xs = np.where(fg[y0:y0 + side].any(0))[0]; x0 = int((xs.min() + xs.max()) / 2) - side // 2; x0 = max(0, min(w0 - side, x0)) if side <= w0 else x0; Q = Image.new('RGB', (side, side), (0, 255, 0)); Q.paste(I, (-x0, -y0)); Q.resize((1254, 1254), Image.LANCZOS).save(f'{d}/{k}_from.png'); json.dump(dict(x=x0, y=y0, side=side), open(f'{d}/{k}.json', 'w'))
def arms_crop(d):   # the same frame as the bust, cut from the full-body arms: both sizes of the arm then have one outline
    if os.path.exists(f'{d}/body_arms.png') and os.path.exists(f'{d}/bust.json') and not os.path.exists(f'{d}/arms_from.png'): c = json.load(open(f'{d}/bust.json')); Image.open(f'{d}/body_arms.png').convert('RGB').crop((c['x'], c['y'], c['x'] + c['side'], c['y'] + c['side'])).resize((1254, 1254), Image.LANCZOS).save(f'{d}/arms_from.png')
def main():
    d = os.path.abspath(sys.argv[1]); p = json.load(open(d + '/plan.json', encoding='utf-8')); J = jobs(p) if os.path.exists(d + '/full.png') else {'full': (['art'], TALL, FULL.format(who=p['who']))}
    if 'full' not in J: crops(d, p); arms_crop(d) if p.get('head') else None
    os.makedirs(d + '/prompts', exist_ok=True); only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else list(J); src = lambda s: os.path.join(HERE, 'template.png') if s == '@template' else f'{d}/{s}.png'
    for k, (s, size, t) in J.items():
        J[k] = (s, t + f'\n{BG}\n{size}\nMake exactly one final picture with your built-in image tool and save it as {d}/{k}.png. Do not draw it with code and do not edit it afterwards. If the image tool is not available, stop and say so. Do not use any other paid service.\n'); open(f'{d}/prompts/{k}.txt', 'w', encoding='utf-8').write('Pictures: ' + ', '.join(f'{i + 1} = {src(x)}' for i, x in enumerate(s)) + '\n\n' + J[k][1])
    if '--list' in sys.argv: print('\n'.join(f'{k:11s} needs {", ".join(s)}' for k, (s, _) in J.items())); return
    bad, sem = set(), threading.Semaphore(int(os.environ.get('DRAW_JOBS', 5)))
    def run(k):
        out = f'{d}/{k}.png'
        if os.path.exists(out): return
        while not all(os.path.exists(src(s)) for s in J[k][0]):
            if any(s in bad for s in J[k][0]): bad.add(k); return
            time.sleep(1)
        with sem:
            t0 = time.time(); a = [x for s in J[k][0] for x in ('-i', src(s))]
            with open(f'{d}/prompts/{k}.log', 'w') as f: subprocess.run(['codex', 'exec', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="max"', '--disable', 'plugins', '--skip-git-repo-check', '-s', 'workspace-write', *a, '-'], input=J[k][1], text=True, stdout=f, stderr=f, cwd=d)
            if not os.path.exists(out): bad.add(k)
            if k == 'body_arms' and p.get('head') and k not in bad: arms_crop(d)
            print(f'{k:11s}', 'ok' if k not in bad else f'FAILED, see prompts/{k}.log', f'{time.time() - t0:.0f}s', flush=True)
    todo = [k for k in only if k in J]
    with ThreadPoolExecutor(max(1, len(todo))) as ex: list(ex.map(run, todo))
    if not bad and 'full' in J: return main()
    print('missing: ' + ', '.join(sorted(bad)) if bad else 'all drawn'); sys.exit(bool(bad))
if __name__ == '__main__': main()
