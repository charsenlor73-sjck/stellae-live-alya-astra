# Making a character with a coding agent

This file is for the agent (Claude Code, Codex and others). The person gives you one picture and a few words about who the character is. You give back `characters/<id>/` and `<id>.stellae.zip`: a character that moves, shows feelings and talks.

Setup: Python 3.10 or newer, `pip install -r tools/requirements.txt`. Drawing needs an image tool that can edit pictures: your own, or the Codex CLI signed in (`codex login`).

**Before you start, check two things.** The person must have the right to use the picture. The result must be a tasteful outfit: chest, hips and belly covered, nothing see-through, no suggestive pose. If either is not true, say so and stop.

With the Codex CLI the whole job is one command, and you only look at the results:

```
python -I tools/make.py picture.png --id nova --about "Nova, host of a midnight radio show. Calm, clever, a little mysterious."
```

Doing it step by step is the same work:

## 1. Plan → `work/<id>/plan.json` and `work/<id>/profile.json`

Put the picture in `work/<id>/art.png`. If it already is a full-body standing picture on flat #00FF00 green with the arms away from the body and at least 1500 px high, name it `full.png` instead.

Look at it and write `plan.json`. Every text is English and says what is really in the picture. It goes straight into the drawing prompts.

```json
{
  "id": "nova",
  "who": "face, eyes, hairstyle, hair colours, headwear and clothes above the waist, in one or two sentences",
  "front": "what lies in front of the face or is worn on the head: the fringe, the strands beside the ears, the hair clip ...",
  "armwear": "what the arms wear below the shoulder, such as 'the long black gloves'. Leave it out for bare arms",
  "armsBehind": true,
  "sleeves": "with armsBehind: the piece of clothing that lies over the top of the arm, such as 'the off-shoulder band'",
  "behind": { "long": "the long hair behind the body", "wing": "...", "tail": "..." }
}
```

- `armsBehind`: true when clothes lie over the top of the arm (off-shoulder bands, puff sleeves, capes). False when the sleeve belongs to the arm, or the shoulder is bare.
- `behind`: only what exists. `long` is for hair that reaches below the shoulders.
- `wingFront`: true when the wings lie over the long hair in the picture.
- `head`: only for a big head on a small body (chibi, about 2 to 4 heads tall): `{"chin": 638, "x": 514}`, the y of the chin and the x of the middle of the face in `full.png`. The character then keeps its own proportions and is not fitted to `tools/template.png`.
- `crop`: `{"long": [0, 0.77]}` sets which part of the height of `full.png` is used for a layer behind the body. Use it when the end of the hair is cut off.

`profile.json` is who the character is. Copy the shape from `characters/claude/profile.json`: name, role, tagline, credit, color, persona, greeting, hints, samples and voice, each in `en` and `zh`, with one entry in `looks`. The persona says how the character talks and what they care about. Characters are adults unless the person says otherwise. In `greeting` and `samples`, every sentence starts with a tag such as `[smile 0.7 wave]`; the words you may use are at the top of `src/brain.js`. `samples` are the answers used when no model is connected.

## 2. Draw the layers

`python -I tools/draw.py work/<id>` draws 14 to 17 pictures, five at a time, and takes about ten minutes. If you have your own image tool, run it with `--list` instead and draw the pictures from `work/<id>/prompts/*.txt` in that order.

Look at every picture. Draw one again (delete it, then `--only <name>`) when:

- hair, hands or cloth is left where it should be green, or a part is cut off;
- something moved: a layer has to lie exactly on the picture it was made from;
- a hand does not have five fingers, or the wave and talk arms do not start at the same shoulder.

## 3. Measure

`python -I tools/measure.py work/<id>` reads the eyes, jaw, brows, nose, mouth, waist and legs straight off the drawings (`tools/trace.py`), so big eyes and other proportions work too. When a face cannot be read it says so and falls back to an average face; check that one closely. Look at:

- `check_face.png`: red = upper lid, right under the lashes. Purple = lower lid, on the edge of the eye. Blue = iris. Orange = jaw, on the drawn line. Green boxes = brows, nose, mouth. Each box holds its part completely and nothing else.
- `check_hair.png`: the red and blue areas hold the side strands that swing by themselves. The green line is where they start; it belongs above the eyes and below the top of the head.
- `check_body.png`: blue line = waist, purple line = hips, red shapes = legs from hip to sole.

White or lilac hair that keeps a green edge: set `{"head": {"noGreen": "violet-hair"}}` in `fix.json`. Up to 3 px off is fine. Otherwise write the corrected numbers into `work/<id>/fix.json`, with the same keys as `recipe.json`, and measure again:

```json
{ "head": { "mouthbox": [594, 534, 684, 564] }, "body": { "waistPx": 520 } }
```

## 4. Build and look

```
python -I tools/build.py work/<id>
node tools/look.mjs <id>        # needs Chrome or Chromium; writes work/<id>/look.jpg
```

`look.jpg` shows the character calm, laughing, sad, blinking, turned both ways, waving, and in full. Check that no part of another layer shows at the edges, that the closed eyes sit where the open ones were, that both arms join the shoulders, and that skin colour is the same on face, body and arms.

Then run `node bridge/server.mjs` and open http://localhost:8790. Tell the person where the `.stellae.zip` is: it can be dropped onto the page. To keep the character in the list on the left, add the id to `characters/index.json`.
