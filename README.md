<p align="center"><img src="docs/demo.webp" alt="Four characters answer the same question. The one who is speaking moves, blushes and looks away." width="100%"><br><sub>Real replies from GPT-6 Astra. The tag in front of each sentence moves the character. Waiting time cut.</sub></p>

<h1 align="center">Stellae Live</h1>
<p align="center"><b>Turn one illustration into a character that moves, feels and talks with your AI.</b><br>
Full body and close-up · 11 emotions · lip sync · Claude, Codex, Ollama or any compatible model · plain JavaScript, no build step</p>
<p align="center"><a href="https://rloyd.github.io/stellae-live/">Try it in the browser</a> · <a href="README.zh-CN.md">中文说明</a> · <a href="https://stellae.world">stellae.world</a></p>

A moving picture is only half of a companion. The other half is that she reacts to *what is being said*, at the moment it is said. We have spent more than a year putting animated characters and AI companionship together in our own app. This repository is that link as open source: the rig, the protocol between the language model and the body, and the tools that turn a flat drawing into layers.

The rig was written with Claude Opus 5.6. The characters were drawn with GPT-6 Astra through the Codex CLI.

## Try it

**In the browser:** open the [live page](https://rloyd.github.io/stellae-live/). Characters answer with prepared lines there, because a web page has no model behind it.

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

Voices: the browser's own voice works everywhere. On a Mac the bridge uses `say`. For better ones set `DOUBAO_TTS_KEY`, or `TTS_BASE_URL` (+ `TTS_API_KEY`, `TTS_MODEL`) for a compatible speech server.

The bridge listens on your computer only, and keys never reach the page. What you type goes to the model you chose. Claude Opus 5.6 keeps requests for 30 days; set `STELLAE_CLAUDE_MODEL=claude-opus-5-5` if your organization needs zero data retention.

## Make your own character

You need one picture you have the rights to, Python 3.10 or newer, and the [Codex CLI](https://github.com/openai/codex) signed in (it does the drawing, on your own plan).

```bash
pip install -r tools/requirements.txt
python -I tools/make.py picture.png --id nova --about "Nova, host of a midnight radio show. Calm, clever, a little mysterious."
```

What happens:

1. **Plan.** The agent looks at the picture and writes down what is in front, what is behind, and who the character is.
2. **Draw.** 14 to 17 layers are drawn from the picture: body without arms, arms, a waving arm, front hair, back hair, the face under the hair, a laughing face, wings, tail.
3. **Measure.** The tools find the eyelids, irises, brows, mouth, jaw, waist and legs. The agent looks at the result and corrects it.
4. **Build.** You get `characters/nova/` and a single `nova.stellae.zip`. Drop it onto the page, and she is there.

Nova was made exactly this way, with that one command and no retouching: [`examples/nova.png`](examples/nova.png) went in, [`examples/nova.stellae.zip`](examples/nova.stellae.zip) came out about eight minutes later. Download the zip and drop it on the page to meet her.

![Nova, made from one picture](docs/nova.jpg)

Using Claude Code, or another agent? Open this folder and say *"Make picture.png into a character."* [AGENTS.md](AGENTS.md) tells it how, step by step.

Not every drawing works on the first try. Faces that look straight at the viewer, arms away from the body and simple hands work best. Look at `work/<id>/look.jpg`, and have a bad layer drawn again.

## How the words move the body

The model writes one short tag before each sentence:

```
[surprised 0.8 bounce] Wait, you got the job? [happy 1 wave] Tell me everything!
[remember: they start a new job in January]
```

- **emotion, strength, gesture.** Emotions: `neutral listening thinking smile happy surprised shy tender pout sad proud`. Gestures: `nod shake tilt lean bounce breathe gaze away wave talk`.
- The tag never reaches the screen or the voice. The answer is cut into sentences while it streams in, so the character begins after the first sentence instead of after the whole answer.
- The mouth follows the loudness of the voice that is actually playing. Between turns she breathes, blinks, looks around and follows your pointer.
- `remember` keeps small facts on your computer, and you can delete them in the page.
- Patting her head or touching her cheek is sent to the model as an action, so she answers it in character.

Use only the parts you want:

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

## The characters

| | |
| --- | --- |
| **Stellae (星黎)** | The girl at the centre of [Stellae World](https://stellae.world), in four outfits |
| **Claude-chan** | Fan-made personification. Unofficial, not affiliated with Anthropic |
| **GPT-chan** | Fan-made personification. Unofficial, not affiliated with OpenAI |
| **Wukong** | Our own design, after the public-domain novel *Journey to the West* |
| **Alice** | Our own design, after the public-domain books by Lewis Carroll |

They are AI characters and say so when someone sincerely asks.

## What it is not

- It is not a Live2D Cubism model, and it does not read or write `.moc3`. It is a small rig of our own that moves in that style. Live2D is a trademark of Live2D Inc.
- Characters face the viewer. They turn the head and lean, but do not turn around or walk.
- Each arm has two extra poses, wave and open palm. Fingers do not move one by one.

## Stellae World

Stellae is an AI companion we are building with our community. Support for `.stellae.zip` characters in the companion app is **in the works**; it is not there yet. The app is in closed beta, and you can ask for a place at [stellae.world](https://stellae.world).

## Licence

- **Code:** MIT, see [LICENSE](LICENSE).
- **Characters and pictures:** not MIT. Free to play with and share without charge, no commercial use. See [ART-LICENSE.md](ART-LICENSE.md). What you make from your own picture is yours.

## Thanks

We learned a lot from reading these projects. The code here is our own: [LivLiv Player](https://github.com/livliv-dev/player), [soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk), [see-through](https://github.com/shitagaki-lab/see-through), [AIRI](https://github.com/moeru-ai/airi), [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber), [charivo](https://github.com/zeikar/charivo), and LobeHub's Live2D Studio.
