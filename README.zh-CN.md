<p align="center"><img src="docs/demo.webp" alt="六位角色轮流回答同一个问题，会动、会脸红、会移开目光" width="100%"><br><sub>真实回答来自 GPT-6 Astra，有删减。每句话前面的标签带动角色。</sub></p>

<h1 align="center">Stellae Live</h1>
<p align="center"><b>把一张立绘，变成会动、有表情、能和你的 AI 对话的角色。</b><br>
全身和特写都能动 · 11 种情绪 · 口型同步 · 可接 Claude、Codex、Ollama 或任何兼容模型 · 纯 JavaScript，不用打包</p>
<p align="center"><a href="https://rloyd.github.io/stellae-live/">网页直接试</a> · <a href="README.md">English</a> · <a href="https://stellae.world">stellae.world</a></p>

陪伴角色应该在你说出那句话的当下，对**你说的内容**有反应。过去一年多，我们一直在自己的应用里做这件事。这个仓库把中间那一层开源：骨架、大模型和身体之间的约定，以及把一张平面图拆成图层的工具。骨架用 Claude Opus 5.6 写成，角色由 GPT-6 Astra 通过 Codex CLI 绘制。

## 先试试

**网页版：** 打开[在线页面](https://rloyd.github.io/stellae-live/)。网页背后没有接模型，角色会用准备好的台词回应你。

**接上真的模型，** 在自己的电脑上运行（需要 Node 22 或更新）：

```bash
git clone https://github.com/Rloyd/stellae-live.git
cd stellae-live
node bridge/server.mjs
```

打开 http://localhost:8790 。它会自动用找到的第一个模型：

| 模型 | 需要准备 |
| --- | --- |
| **Claude**（`claude-opus-5-6`） | 先 `npm install`，再 `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart` |
| **Codex CLI** | `codex login`，不用 API 密钥 |
| **Ollama** | 本机正在运行 Ollama |
| **其他模型** | 设置 `LLM_BASE_URL`、`LLM_MODEL`，需要时加 `LLM_API_KEY`，支持 chat-completions 格式即可 |

- **语音：** 默认用浏览器自带的声音，Mac 上用系统的 `say`。想要更好的声音，可以设置 `DOUBAO_TTS_KEY`（豆包语音合成 2.0），或用 `TTS_BASE_URL`（加 `TTS_API_KEY`、`TTS_MODEL`）接兼容的语音服务。
- **隐私：** 服务只在你自己的电脑上监听，密钥不会传给网页。你输入的话会发给你选的模型。Claude Opus 5.6 会保留请求 30 天；如果你的组织要求零数据保留，请设置 `STELLAE_CLAUDE_MODEL=claude-opus-5-5`。

## 做你自己的角色

需要一张你有权使用的图、Python 3.10 或更新，以及已登录的 [Codex CLI](https://github.com/openai/codex)（由它画图，用的是你自己的额度）。

```bash
pip install -r tools/requirements.txt
python -I tools/make.py 图片.png --id alice2 --about "长大后的爱丽丝。好奇、机灵，满脑子奇怪的逻辑。"
```

它会看图写计划，画出 14 到 17 张图层，量好五官和身体的位置，最后得到 `characters/alice2/` 和一个 `alice2.stellae.zip`。把这个文件拖进网页，角色就来了。

![爱丽丝，从一张图做成](docs/alice.jpg)

爱丽丝就来自 [`examples/alice.png`](examples/alice.png) 这一张图，你可以拿它先试一遍。我们实测全程 10 分 26 秒。

- **什么图最容易：** 正脸看镜头、手臂离开身体、手势简单。短发、长发、大头小身体、高个子男性都可以做。
- **效果不对时：** 看一眼 `work/<id>/look.jpg`，把不好的图层单独重画。
- **用编程助手：** 打开这个文件夹，直接说“把 图片.png 做成角色”。每一步和每个设置都写在 [AGENTS.md](AGENTS.md) 里。

## 台词怎么带动身体

模型在每句话前写一个短标签：

```
[surprised 0.8 bounce] 等等，你拿到那份工作了？[happy 1 wave] 快从头讲给我听！
[remember: 对方一月要去新公司上班]
```

- 标签先写情绪和强度，最后可以加一个动作。全部名称见[标签列表](src/brain.js)。每个角色能用哪些手势，取决于角色包里有哪些手臂图层。
- 标签不会显示，也不会念出来。回答一边生成一边切成句子，第一句出来角色就开始演。嘴型跟着正在播放的声音走。
- `remember` 把小事记在你自己的电脑上，在页面里可以删掉。摸头会作为动作告诉模型。

想把角色放进自己的网页，代码例子见[英文说明](README.md#how-the-words-move-the-body)。`src/brain.js` 是提示词和标签解析，`src/director.js` 管文字、声音和身体的时间，`src/rig.js` 是 WebGL 骨架。

## 测试艾莉 v3

选中艾莉，展开「艾莉表情 / 动作快捷测试栏」，可以试用 18 种表情、8 个动作和 3 个镜头。再点一次选中的手势就能放下手臂。「静止待机态对照」会立即定格在全身正面，点旁边的播放键恢复互动。

自动截图时，等 `window.stellae.ready` 为真并选中艾莉，再用 [`window.__alyaTest` 示例](README.md#testing-alya-v3) 操作。每次调用返回时，画布 `#cv` 已经定格。先选表情，再设置叠加效果。腮红范围是 0 到 2，暗影和汗滴是 0 到 1。传入 `null` 可以恢复该表情的默认效果。

## 角色

- **星黎（Stellae）：** [星黎宇宙](https://stellae.world)的主角，四套造型。
- **Claude 娘、GPT 娘：** 同人拟人，非官方，与 Anthropic、OpenAI 无关。
- **悟空、爱丽丝、德古拉、夏洛克：** 取自公版名著的原创造型。

他们都是 AI 角色，有人认真问起时会如实说明。

## 使用前要知道

- 这是我们自己写的小骨架，动起来是 Live2D 那种风格。它不是 Cubism 模型，不能读写 `.moc3`。Live2D 是 Live2D Inc. 的商标。
- 浏览器没有 WebGL2 时（图形加速被关、部分内置浏览器），网页会改用处理器画图，能正常用，画面稍软。
- 角色一直正面朝向你，可以转头、倾身和切换手势。每个手势都有对应的手部画稿，手指不能单独动。
- 在我们的陪伴应用里使用 `.stellae.zip` 角色的功能**正在接入，现在还不能用**。应用正在内测，可以到 [stellae.world](https://stellae.world) 申请。

## 许可

- **代码：** MIT，见 [LICENSE](LICENSE)。
- **角色和图片：** 不是 MIT。可以免费玩、免费分享，不能商用，见 [ART-LICENSE.md](ART-LICENSE.md)。用你自己的图做出来的角色归你。

**致谢：** [LivLiv Player](https://github.com/livliv-dev/player)、[soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk)、[see-through](https://github.com/shitagaki-lab/see-through)、[AIRI](https://github.com/moeru-ai/airi)、[Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)、[charivo](https://github.com/zeikar/charivo) 和 LobeHub 的 Live2D Studio。我们从中学到很多，这里的代码是自己写的。
