<img src="assets/icon.svg" width="64" height="64" alt="">

# InspireDecode（灵感解码）

浏览器扩展：在小红书图文笔记页取证，用你自己的 OpenAI-compatible 多模态模型反推出**复刻蓝图**，复制给下游 agent 做爆款复刻。

前端取证 + BYOK（Bring Your Own Key）：没有后端、不托管密钥、不代付模型费用，图片只发送到你配置的模型端点。

## 功能（v1）

- 小红书图文笔记取证：优先读取页面接口响应，回退 SSR 状态与 DOM。
- 原图直拉并缩放为 JPEG；失败时用 `captureVisibleTab` 截屏裁剪兜底。
- 模型调用产出严格 JSON 的复刻蓝图（输出非法 JSON 时自动修复重试一次）：爆款诊断、逐图中文素材提示词、封面/标题/正文/话题、轮播顺序与排版、执行清单。
- 蓝图按“图文版四步法”生成：机器可测硬数据、10% 网格坐标与真实瑕疵、按图型分流模板、目标模型限制；自包含，纯文本 agent 也能执行。
- 复制整份 Markdown、JSON 或单张素材提示词（含负面提示词），也可导出素材包到本地目录。扩展只负责解码，生图由你自己的 agent 执行。
- 本地历史最多 50 条，不存图片。

## 环境要求

- Node.js 20.19+（推荐 22 LTS）
- Chrome / Edge 116+（Side Panel API）
- 一个支持图片输入的 OpenAI-compatible 端点（Base URL、API Key、模型名）

## 安装与加载

已有 Chrome 版 ZIP 时，先解压，再到 `chrome://extensions` 开启开发者模式，选择“加载已解压的扩展程序”，选中包含 `manifest.json` 的目录。安装或更新后刷新已经打开的笔记页。

从源码构建时运行以下命令。

```bash
npm install
npm run build
```

在 `chrome://extensions` 打开“开发者模式”，选择“加载已解压的扩展程序”，指向：

```
.output/chrome-mv3
```

开发时用 `npm run dev`，WXT 会启动带扩展的 Chrome 并在源码变化时热更新。

## 使用

1. 打开小红书图文笔记页（`https://www.xiaohongshu.com/explore/...`）。
2. 点击页面右下角“✦ 解码”悬浮按钮，或点击扩展工具栏图标打开侧边栏。
3. 在“端点与设置”填入 Base URL、API Key、模型名；需要时补充自定义 headers。保存后点“测试连接”，探针会发送一张小图确认端点具备视觉能力。
4. 点“取证当前笔记”，确认标题、作者、互动数据与图片缩略图。
5. 点“解码”。完成后可复制 Markdown / JSON / 单张提示词，或导出素材包。
6. 导出时选择目录会写入素材包；取消目录选择则只把 Markdown 复制到剪贴板。

## 导出内容

选择目录后写入一个以笔记 ID 命名的子目录：

```
inspiredecode_<noteId>/
  images/01.jpg …
  contact_sheet.jpg
  blueprint.md
  blueprint.json
  agent-instructions.md
```

目录由用户在每次导出时选择；取消选择则不会写文件。文件名使用 ASCII 安全字符。

## 隐私与安全

- API Key 只存 `chrome.storage.local`，不写入代码、日志或文档。
- 笔记图片与元数据直接从浏览器发送到你配置的模型端点，不经过任何中转服务。
- 扩展不含统计、遥测或远程配置。
- 截屏兜底需要目标笔记标签页处于活动状态；取证期间请不要切走标签页或缩放页面。

## 已知限制

- v1 只支持小红书图文笔记；抖音视频、抽帧拼图、ASR 等留待 v2。
- 模型必须支持图片输入；DeepSeek 等不支持视频输入的端点无法直接处理视频。
- 小红书 DOM 选择器与接口字段可能随线上版本变化，DOM 回退为 best-effort；接口与 SSR 取证的字段以固定 fixture 测试。
- 默认最多取证 9 张图片。原图拉取失败且没有可用视口坐标时，会跳过该图。侧边栏显示实际取证数量与原笔记中的序号，复刻蓝图和素材包按成功取证的顺序连续编号。
- 如果封面缺失，打开笔记首图后重新取证再解码。全部失败时报 `CAPTURE_FAILED`。素材包中的图片是本次用于解码的 JPEG，可能经过缩放或截屏裁剪。

## 开发

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # 生产构建到 .output/chrome-mv3
npm run zip         # 打包 zip
```

架构、模块契约与验收标准见 [docs/architecture.md](docs/architecture.md)；领域术语见 [docs/GLOSSARY.md](docs/GLOSSARY.md)；复刻方法见 [docs/reference/replication-method.md](docs/reference/replication-method.md)；关键决策见 [docs/adr/](docs/adr/)。
