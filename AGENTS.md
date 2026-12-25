# Making a character with a coding agent

This file is for the agent (Claude Code, Codex and others). The person gives you one picture and a few words about who the character is. You give back `characters/<id>/` and `<id>.stellae.zip`: a character that moves, shows feelings and talks.

**Check two things first.** The person must have the right to use the picture. The result must be a tasteful outfit: chest, hips and belly covered, nothing see-through, no suggestive pose. If either is not true, say so and stop.

Setup: Python 3.10 or newer, `pip install -r tools/requirements.txt`, and an image tool that can edit pictures: your own, or the Codex CLI signed in (`codex login`). With the Codex CLI the whole job is one command, and you only look at the results:

```
python -I tools/make.py picture.png --id alice2 --about "Alice, all grown up. Curious, quick, full of strange logic."
```

The four steps below are the same work by hand.

## 1. Plan → `work/<id>/plan.json` and `work/<id>/profile.json`

Put the picture in `work/<id>/art.png`. If it already is a full-body standing picture on flat #00FF00 green, arms away from the body, at least 1500 px high, name it `full.png` instead.

Write `plan.json` in English. Say only what is really in the picture: the text goes straight into the drawing prompts.

```json
{
  "id": "alice2",
  "who": "face, eyes, hairstyle, hair colours, headwear and clothes above the waist, in one or two sentences",
  "front": "what lies in front of the face or is worn on the head: the fringe, the strands beside the ears, the hair clip ...",
  "armwear": "what the arms wear below the shoulder, such as 'the long black gloves'. Leave it out for bare arms",
  "armsBehind": true,
  "sleeves": "with armsBehind: the piece of clothing that lies over the top of the arm, such as 'the off-shoulder band'",
  "behind": { "long": "the long hair behind the body", "wing": "...", "tail": "..." }
}
```

- `armsBehind`: true when clothes lie over the top of the arm (off-shoulder bands, puff sleeves, capes). False when the sleeve belongs to the arm, or the shoulder is bare.
- `behind`: only what exists. `long` is hair that reaches below the shoulders.
- `wingFront`: true when the wings lie over the long hair.
- `head`: keeps the character's own proportions instead of fitting them to `tools/template.png`, which is a girl. `{"chin": 638, "x": 514}` is the y of the chin and the x of the middle of the face in `full.png`. Use it for a big head on a small body (2 to 4 heads tall). For men and other tall figures (7 to 8 heads) add `"span": 2.1`, so the bust shows the shoulders too.
- `backHair`: only for short or tied hair: how the hair behind the head ends, such as "a round, closed shape of short hair that ends at the nape". Without it the hair is drawn down to the edge of the picture.
- `crop`: `{"long": [0, 0.77]}` is the part of the height of `full.png` used for a layer behind the body. Use it when the end of the hair is cut off.

`profile.json` is who the character is. Copy the shape from `characters/claude/profile.json`: name, role, tagline, credit, color, persona, greeting, hints, samples and voice, each in `en` and `zh`, with one entry in `looks`. The persona says how the character talks and what they care about. Characters are adults unless the person says otherwise. In `greeting` and `samples` (the answers without a model) every sentence starts with a tag such as `[smile 0.7 wave]`; the words you may use are at the top of `src/brain.js`.

## 2. Draw the layers

`python -I tools/draw.py work/<id>` draws 14 to 17 pictures, five at a time, in about ten minutes. With your own image tool, run it with `--list` and draw the pictures from `work/<id>/prompts/*.txt` in that order.

Look at every picture. Draw one again (delete it, then `--only <name>`) when:

- hair, hands or cloth is left where it should be green, or a part is cut off;
- something moved: a layer has to lie exactly on the picture it was made from;
- a hand does not have five fingers, or the wave and talk arms do not start at the same shoulder.

## 3. Measure

`python -I tools/measure.py work/<id>` reads the face and body straight off the drawings. When a face cannot be read it says so and falls back to an average face; check that one closely. Look at:

- `check_face.png`: red = upper lid, right under the lashes. Purple = lower lid, on the edge of the eye. Blue = iris. Orange = jaw, on the drawn line. Green boxes = brows, nose, mouth; each holds its part completely and nothing else.
- `check_hair.png`: the red and blue areas hold the side strands that swing by themselves. The green line is where they start, above the eyes and below the top of the head.
- `check_body.png`: blue line = waist, purple line = hips, red shapes = legs from hip to sole.

Up to 3 px off is fine. Otherwise write the corrected numbers into `work/<id>/fix.json`, with the same keys as `recipe.json`, and measure again:

```json
{ "head": { "mouthbox": [594, 534, 684, 564] }, "body": { "waistPx": 520 } }
```

More settings, all under `head`:

- `noGreen`: `"violet-hair"` when white or lilac hair keeps a green edge.
- `lids`: for very narrow eyes that are not read well. Write down only the two lids, `[[upper, lower], [upper, lower]]`, left eye of the picture first, and the rest is measured from them. Each lid is 6 to 11 `[x, y]` points from corner to corner, in the numbers on the edge of `check_face.png`. The upper one follows the lower edge of the lash.
- `lidThin`: thickness of the line of a closed eye, such as 0.5, when narrow eyes close with too heavy a line.
- `mouth`: `{"big": 1, "tall": 1}` is the size of the laughing mouth, `c` how much the resting mouth smiles (0 to 1).
- `browHair`: how far the brows disappear under dark hair (0 to 1).

## 4. Build and look

```
python -I tools/build.py work/<id>
node tools/look.mjs <id>        # needs Chrome or Chromium; writes work/<id>/look.jpg
```

Check in `look.jpg` that no part of another layer shows at the edges, that the closed eyes sit where the open ones were, that both arms join the shoulders, and that skin colour is the same on face, body and arms.

Then run `node bridge/server.mjs` and open http://localhost:8790. Tell the person where the `.stellae.zip` is: it can be dropped onto the page. To keep the character in the list on the left, add the id to `characters/index.json`.
