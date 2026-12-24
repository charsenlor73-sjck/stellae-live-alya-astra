<p align="center"><img src="docs/demo.webp" alt="四位角色回答同一个问题，说话的那位会动、会脸红、会移开目光" width="100%"><br><sub>真实回答来自 GPT-6 Astra。每句话前面的标签带动角色。等待时间已剪短。</sub></p>

<h1 align="center">Stellae Live</h1>
<p align="center"><b>把一张立绘，变成会动、有表情、能和你的 AI 对话的角色。</b><br>
全身和特写都能动 · 11 种情绪 · 口型同步 · 可接 Claude、Codex、Ollama 或任何兼容模型 · 纯 JavaScript，不用打包</p>
<p align="center"><a href="https://rloyd.github.io/stellae-live/">网页直接试</a> · <a href="README.md">English</a> · <a href="https://stellae.world">stellae.world</a></p>

会动的立绘只是陪伴的一半。另一半是：她要在你说出那句话的当下，对**你说的内容**有反应。过去一年多，我们一直在自己的应用里把动态角色和 AI 陪伴做到一起。这个仓库把中间那一层开源出来：角色骨架、语言模型和身体之间的协议，以及把一张平面图拆成图层的工具。

骨架用 Claude Opus 5.6 写成，角色由 GPT-6 Astra 通过 Codex CLI 绘制。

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

语音：浏览器自带的声音到处能用，Mac 上会用系统的 `say`。想要更好的声音，可以设置 `DOUBAO_TTS_KEY`（豆包语音合成 2.0），或用 `TTS_BASE_URL`（加 `TTS_API_KEY`、`TTS_MODEL`）接兼容的语音服务。

联动服务只在你自己的电脑上监听，密钥不会传给网页。你输入的话会发给你选的模型。Claude Opus 5.6 会保留请求 30 天；如果你的组织要求零数据保留，请设置 `STELLAE_CLAUDE_MODEL=claude-opus-5-5`。

## 做你自己的角色

需要一张你有权使用的图、Python 3.10 或更新，以及已登录的 [Codex CLI](https://github.com/openai/codex)（由它画图，用的是你自己的额度）。

```bash
pip install -r tools/requirements.txt
python -I tools/make.py 图片.png --id nova --about "诺娃，午夜电台主持人。沉静、聪明，有一点神秘。"
```

它会做四件事：

1. **看图写计划。** 助手看清哪些在前、哪些在后，并写出她是谁。
2. **画图层。** 从这张图画出 14 到 17 张图层：无臂的身体、手臂、挥手的手臂、前发、后发、头发底下的脸、大笑的脸、翅膀、尾巴。
3. **量位置。** 工具找出眼睑、瞳孔、眉毛、嘴、下巴、腰和腿，助手看图核对并修正。
4. **组装。** 得到 `characters/nova/` 和一个 `nova.stellae.zip`。把它拖进网页，她就来了。

诺娃就是这样做出来的，只跑了这一条命令，没有手工修图：放进去的是 [`examples/nova.png`](examples/nova.png)，大约八分钟后得到 [`examples/nova.stellae.zip`](examples/nova.stellae.zip)。下载这个 zip 拖进网页，就能见到她。

![诺娃，从一张图做成](docs/nova.jpg)

用 Claude Code 或别的编程助手？打开这个文件夹，直接说“把 图片.png 做成角色”。[AGENTS.md](AGENTS.md) 会一步步告诉它怎么做。

不是每张图都能一次成功。正脸看镜头、手臂离开身体、手势简单的图最容易。做完看一眼 `work/<id>/look.jpg`，不好的图层单独重画就行。

## 台词怎么带动身体

模型在每句话前写一个短标签：

```
[surprised 0.8 bounce] 等等，你拿到那份工作了？[happy 1 wave] 快从头讲给我听！
[remember: 对方一月要去新公司上班]
```

- **情绪、强度、动作。** 情绪：`neutral listening thinking smile happy surprised shy tender pout sad proud`。动作：`nod shake tilt lean bounce breathe gaze away wave talk`。
- 标签不会显示，也不会念出来。回答一边生成一边切成句子，所以第一句出来她就开始演，不用等整段说完。
- 嘴型跟着正在播放的声音走。不说话时，她会呼吸、眨眼、看看别处，也会看向你的鼠标。
- `remember` 把小事记在你自己的电脑上，在页面里可以删掉。
- 摸头、碰脸会作为动作告诉模型，她会按自己的性格回应。

也可以只拿你需要的部分，例子见[英文说明](README.md#how-the-words-move-the-body)。`src/brain.js` 是提示词和标签解析，`src/director.js` 管文字、声音和身体的时间，`src/rig.js` 是 WebGL 骨架。

## 角色

| | |
| --- | --- |
| **星黎（Stellae）** | [星黎宇宙](https://stellae.world)的主角，四套造型 |
| **Claude 娘** | 同人拟人，非官方，与 Anthropic 无关 |
| **GPT 娘** | 同人拟人，非官方，与 OpenAI 无关 |
| **悟空** | 取自公版小说《西游记》的原创造型 |
| **爱丽丝** | 取自公版童话《爱丽丝梦游仙境》的原创造型 |

她们都是 AI 角色，有人认真问起时会如实说明。

## 它不是什么

- 它不是 Live2D Cubism 模型，不能读写 `.moc3`。这是我们自己写的小骨架，动起来是那种风格。Live2D 是 Live2D Inc. 的商标。
- 角色正面朝向你，可以转头和倾身，不能转身或走路。
- 每只手臂多一个姿势，一边挥手，一边摊手；手指不能单独动。

## 星黎宇宙

星黎是我们和社区一起做的 AI 陪伴。在陪伴应用里使用 `.stellae.zip` 角色的功能**正在接入，现在还不能用**。应用正在内测，可以到 [stellae.world](https://stellae.world) 申请。

## 许可

- **代码：** MIT，见 [LICENSE](LICENSE)。
- **角色和图片：** 不是 MIT。可以免费玩、免费分享，不能商用，见 [ART-LICENSE.md](ART-LICENSE.md)。用你自己的图做出来的角色归你。

## 致谢

我们读了这些项目，学到很多，这里的代码是自己写的：[LivLiv Player](https://github.com/livliv-dev/player)、[soullink-emotion-sdk](https://github.com/nanlingyin/soullink-emotion-sdk)、[see-through](https://github.com/shitagaki-lab/see-through)、[AIRI](https://github.com/moeru-ai/airi)、[Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)、[charivo](https://github.com/zeikar/charivo)，以及 LobeHub 的 Live2D Studio。
