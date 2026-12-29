<p align="center"><img src="docs/demo.webp" alt="Six characters answer the same question, one after another. They move, blush and look away." width="100%"><br><sub>Real replies from GPT-6 Astra, shortened. The tag in front of each sentence moves the character.</sub></p>

<h1 align="center">Stellae Live</h1>
<p align="center"><b>Turn one illustration into a character that moves, feels and talks with your AI.</b><br>
Full body and close-up · 11 emotions · lip sync · Claude, Codex, Ollama or any compatible model · plain JavaScript, no build step</p>
<p align="center"><a href="https://rloyd.github.io/stellae-live/">Try it in the browser</a> · <a href="README.zh-CN.md">中文说明</a> · <a href="https://stellae.world">stellae.world</a></p>

A companion should react to *what is being said*, at the moment it is said. We have spent more than a year on that in our own app. This repository is the part in between, as open source: the rig, the protocol between the language model and the body, and the tools that turn a flat drawing into layers. The rig was written with Claude Opus 5.6, and the characters were drawn with GPT-6 Astra through the Codex CLI.

## Try it

**In the browser:** open the [live page](https://rloyd.github.io/stellae-live/). There is no model behind it, so the characters answer with prepared lines.

**With a real model,** on your own computer (Node 22 or newer):

```bash
git clone https://github.com/Rloyd/stellae-live.git
cd stellae-live
node bridge/server.mjs
```

Open http://localhost:8790. The bridge uses the first model it finds:

| Model | What you need |
| --- | --- |
| **Claude** (`claude-opus-5-6`) | `npm install`, then `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart` |
| **Codex CLI** | `codex login`. No API key |
| **Ollama** | Ollama running on this computer |
| **Anything else** | `LLM_BASE_URL`, `LLM_MODEL` and, if needed, `LLM_API_KEY` for a server that speaks the chat-completions format |

- **Voice:** the browser's own voice, or `say` on a Mac. For better ones set `DOUBAO_TTS_KEY`, or `TTS_BASE_URL` (+ `TTS_API_KEY`, `TTS_MODEL`) for a compatible speech server.
- **Privacy:** the bridge listens on your computer only, and keys never reach the page. What you type goes to the model you chose. Claude Opus 5.6 keeps requests for 30 days; set `STELLAE_CLAUDE_MODEL=claude-opus-5-5` if your organization needs zero data retention.

## Make your own character

You need one picture you have the rights to, Python 3.10 or newer, and the [Codex CLI](https://github.com/openai/codex) signed in (it does the drawing, on your own plan).

```bash
pip install -r tools/requirements.txt
python -I tools/make.py picture.png --id alice2 --about "Alice, all grown up. Curious, quick, full of strange logic."
```

It plans the layers, draws 14 to 17 of them, measures the face and body, and builds `characters/alice2/` and a single `alice2.stellae.zip`. Drop the zip onto the page, and the character is there.

![Alice, made from one picture](docs/alice.jpg)

Alice comes from one picture, [`examples/alice.png`](examples/alice.png). Use it for a first try: when we timed it, the command took 10 minutes 26 seconds.

- **What works best:** a face that looks straight at the viewer, arms away from the body, simple hands. Short or long hair, big heads on small bodies and tall men all work.
- **If something looks wrong:** open `work/<id>/look.jpg` and have the bad layer drawn again.
- **With a coding agent:** open this folder and say *"Make picture.png into a character."* [AGENTS.md](AGENTS.md) has every step and setting.

## How the words move the body

The model writes one short tag before each sentence:

```
[surprised 0.8 bounce] Wait, you got the job? [happy 1 wave] Tell me everything!
[remember: they start a new job in January]
```

- Put the emotion and strength first, then an optional gesture. See [the tag lists](src/brain.js) for all names. The character's drawings determine which arm poses are available.
- Tags are never shown or spoken. The answer is cut into sentences while it streams in, so the character begins after the first one. The mouth follows the voice that is playing.
- `remember` keeps small facts on your computer, and you can delete them in the page. A pat on the head reaches the model as an action.

<details>
<summary><b>Use the rig in your own page</b></summary>

```js
import {Rig} from './src/rig.js'
import {character, look} from './src/character.js'

const ch = await character('claude', 'characters/'), l = await look(ch, 'main')
const rig = new Rig(canvas, l.data, l.images)
rig.shot('full')              // full, knee, half, face
rig.setExpr('happy', .9)      // emotion and strength
rig.play('nod')               // a gesture
rig.setPose('wave')           // an arm pose

let last = performance.now()
requestAnimationFrame(function draw(now) {
  rig.step((now - last) / 1000); rig.render(); last = now
  requestAnimationFrame(draw)
})
```

`src/brain.js` has the system prompt and the tag parser, `src/director.js` the timing between text, voice and body, `src/rig.js` the WebGL rig.

</details>

## Testing Alya v3

Select Alya and open **艾莉表情 / 动作快捷测试栏**. The dock animates 18 expressions and eight gestures. Select the same gesture again to lower her arms. **Reset Rest** freezes the full figure, and the play button resumes interaction.

For repeatable screenshots, wait for `window.stellae.ready` and select Alya. Each helper call draws a fixed frame on `#cv` before returning.

```js
const alya = window.__alyaTest
alya.resetRest()
alya.setCamera('bust')       // full, bust, face
alya.setExpression('panic', 1)
alya.setGesture('cover')     // pass '' to release the pose
alya.setOverlays({cheek: 2, shadow: 0, sweat: 0.9})
// Capture #cv here, then call alya.resume() to return to live motion.
```

Set the expression before overriding effects. Blush ranges from 0 to 2, shadow and sweat from 0 to 1. Pass `null` for an effect to restore its expression value.

## The characters

- **Stellae (星黎):** the girl at the centre of [Stellae World](https://stellae.world), in four outfits.
- **Claude-chan, GPT-chan:** fan-made personifications. Unofficial, not affiliated with Anthropic or OpenAI.
- **Wukong, Alice, Dracula, Sherlock:** our own designs, after public-domain books.

They are AI characters and say so when someone sincerely asks.

## Good to know

- This is a small rig of our own that moves in the Live2D style. It is not a Cubism model and does not read or write `.moc3`. Live2D is a trademark of Live2D Inc.
- Without WebGL2 (graphics acceleration off, some embedded browsers) the page draws on the processor. It works, a little softer.
- Characters can turn their heads, lean and change arm poses. They face the viewer throughout. Each hand pose uses a drawing with fixed fingers.
- Support for `.stellae.zip` characters in our companion app is **in the works**; it is not there yet. The app is in closed beta, and you can ask for a place at [stellae.world](https://stellae.world).

## Licence

- **Code:** MIT, see [LICENSE](LICENSE).
- **Characters and pictures:** not MIT. Free to play with and share without charge, no commercial use. See [ART-LICENSE.md](ART-LICENSE.md). What you make from your own picture is yours.

**Thanks** to the projects we learned from: [LivLiv Player](https://github.com/livliv-dev/player), [soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk), [see-through](https://github.com/shitagaki-lab/see-through), [AIRI](https://github.com/moeru-ai/airi), [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber), [charivo](https://github.com/zeikar/charivo) and LobeHub's Live2D Studio. The code here is our own.
