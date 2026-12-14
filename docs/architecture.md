# 系统架构与交互契约

本文是 InspireDecode v1 的模块划分、交互方式与数据格式的唯一设计说明。实现以 `src/shared/` 中的类型为准；本文先于代码存在，框架落地后两者必须保持一致。

## 1. 目标与约束

- v1 只做小红书图文笔记的解码。
- 前端取证 + BYOK：扩展不运营后端，不托管密钥，不代付模型费用。
- 只支持 OpenAI-compatible 端点，接入时用一张小图做视觉探针。
- WXT + React + TypeScript，Manifest V3。
- 不引入 ffmpeg、本地模型、`chrome.debugger` 或重型依赖。

## 2. 模块划分

| 模块 | 职责 | 归属 |
|---|---|---|
| Shell & Contracts | 构建配置、manifest、入口骨架、共享类型/校验/消息契约、模块桩函数 | 框架代理 |
| 小红书适配器 + 内容脚本 | 识别笔记页、拦截页面响应、解析 SSR/DOM、产出 `NoteSample`、页面内悬浮按钮与拾取 | 模块 A |
| 取证管线 | 原图拉取、截屏兜底、缩放、拼图、数量/尺寸限制，产出 `CapturedImage[]` | 模块 B |
| 模型与蓝图 | OpenAI-compatible 客户端、视觉探针、提示词、蓝图 JSON 校验、Markdown 渲染、agent 指令 | 模块 C |
| 侧边栏 UI | 设置、取证/解码进度、蓝图展示、复制、历史、导出入口 | 模块 D |
| 运行时、存储与导出 | 后台消息路由与编排、设置/历史存储、目录授权与素材包写入 | 模块 E |

### 2.1 依赖方向

```
UI (D) ──────► shared
  │
  ├──────────► blueprint (C, 纯函数：渲染/指令)
  ├──────────► export/storage (E)
  └── messages ──► background (E)
background (E) ──► adapters/xiaohongshu (A), capture (B), blueprint/llm (C), storage (E), shared
content (A) ─────► adapters/xiaohongshu (A), shared
content-main (A) ─► adapters/xiaohongshu (A), shared
capture (B) ─────► shared
llm (C) ─────────► shared
blueprint (C) ───► llm (C), shared
```

规则：平台差异只在 `src/adapters/`；蓝图 schema、渲染器和提示词不感知具体平台；浏览器副作用留在入口、capture、storage、export。

## 3. 共享契约

以下类型放在 `src/shared/`，由框架代理实现。模块代理只消费，不修改；确需变更时在交付说明中提出。

### 3.1 领域类型（`src/shared/domain.ts`）

```ts
export type PlatformId = 'xiaohongshu';

export interface NoteAuthor {
  id?: string;
  name: string;
}

export interface NoteStats {
  likes?: number;
  collects?: number;
  comments?: number;
  shares?: number;
}

export interface NoteImage {
  index: number;
  url?: string;
  width?: number;
  height?: number;
  /** 当前视口坐标，供截屏兜底使用；页面滚动后可能失效。 */
  rect?: ImageRect;
}

export interface ImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

export interface NoteSample {
  platform: PlatformId;
  url: string;
  noteId: string;
  title: string;
  desc: string;
  tags: string[];
  author: NoteAuthor;
  stats: NoteStats;
  comments: string[];
  images: NoteImage[];
  capturedAt: string; // ISO 8601
}

export interface CapturedImage {
  index: number;
  dataUrl: string; // image/jpeg
  width: number;
  height: number;
}

export interface CaptureResult {
  note: NoteSample;
  images: CapturedImage[];
}

export interface EndpointConfig {
  baseUrl: string; // 例如 https://api.deepseek.com
  apiKey: string;
  model: string;
  headers?: Record<string, string>;
}

export interface ImageOptions {
  maxImages: number;
  longEdge: number;
  jpegQuality: number; // 0..1
}

export type DecodeOptions = ImageOptions;

export interface Settings {
  endpoint: EndpointConfig;
  options: DecodeOptions;
}

export interface ProbeResult {
  model: string;
  latencyMs: number;
}

export interface GridInfo {
  subjectTopPct?: number;
  subjectHeightPct?: number;
  textBlocks?: string[];
}

export interface CarouselItem {
  index: number;
  role: string; // 封面 / 内页 / ...
  composition: string;
  grid: GridInfo;
  onImageText: string;
  promptZh: string;
  negative: string;
  layout: string;
}

export interface Diagnosis {
  hook: string;
  audience: string;
  emotion: string;
  whyItWorks: string;
  commentBait: string;
}

export interface NoteCopy {
  title: string;
  body: string;
  hashtags: string[];
}

export interface Blueprint {
  version: '1.0';
  sample: {
    platform: PlatformId;
    url: string;
    imageCount: number;
    tags: string[];
    stats: NoteStats;
  };
  diagnosis: Diagnosis;
  carousel: CarouselItem[];
  copy: NoteCopy;
  execution: string[];
}

export interface HistoryEntry {
  id: string;
  createdAt: string; // ISO 8601
  note: NoteSample;
  blueprint: Blueprint;
  markdown: string;
}
```

### 3.2 聊天类型（`src/shared/llm.ts`）

```ts
export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };

export interface ChatMessage {
  role: 'system' | 'user';
  content: string | ChatContentPart[];
}
```

### 3.3 错误（`src/shared/errors.ts`）

```ts
export type ErrorCode =
  | 'NOT_SUPPORTED_PAGE'
  | 'CAPTURE_FAILED'
  | 'IMAGE_FETCH_FAILED'
  | 'PROBE_FAILED'
  | 'MODEL_ERROR'
  | 'INVALID_BLUEPRINT'
  | 'EXPORT_FAILED'
  | 'STORAGE_ERROR'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN';

export interface AppErrorShape {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;
  constructor(code: ErrorCode, message: string, details?: unknown);
}

export function toAppErrorShape(error: unknown): AppErrorShape;
```

### 3.4 消息（`src/shared/messages.ts`）

```ts
export type RuntimeMessage =
  | { type: 'capture:all'; options: ImageOptions }
  | { type: 'decode:start'; capture: CaptureResult; settings: Settings }
  | { type: 'endpoint:probe'; config: EndpointConfig }
  | { type: 'settings:get' }
  | { type: 'settings:save'; settings: Settings }
  | { type: 'history:list' }
  | { type: 'history:get'; id: string }
  | { type: 'history:clear' }
  | { type: 'panel:open' };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorShape };

/** 后台 → 内容脚本的消息。 */
export type ContentMessage = { type: 'capture:note' };

/** 内容脚本响应后台的消息。 */
export type ContentResponse = RuntimeResponse<NoteSample>;

export interface MainWorldResponseEvent {
  source: 'inspiredecode:main';
  type: 'network-response';
  payload: {
    url: string;
    body: unknown;
    at: number;
  };
}
```

### 3.5 常量（`src/shared/constants.ts`）

```ts
export const MESSAGE_SOURCE = 'inspiredecode:main';
export const DEFAULT_OPTIONS: ImageOptions = { maxImages: 9, longEdge: 1024, jpegQuality: 0.8 };
export const HISTORY_LIMIT = 50;
export const BLUEPRINT_VERSION = '1.0' as const;
```

## 4. 模块公开接口

### 4.1 小红书适配器（`src/adapters/xiaohongshu/index.ts`，模块 A）

```ts
export function isSupportedPage(url: string): boolean;

export interface NoteCollector {
  ingestResponse(url: string, body: unknown): void;
  ingestSsrState(state: unknown): void;
  readSsrState(): NoteSample | null;
  readDom(): NoteSample | null;
  getLatest(): NoteSample | null;
}

export function createNoteCollector(): NoteCollector;
```

- `isSupportedPage` 接受 `https://www.xiaohongshu.com/explore/*` 与 `/discovery/item/*`。
- `ingestResponse` 只处理与笔记详情相关的响应；同一 `noteId` 多次响应时合并字段。
- `getLatest` 返回合并后的最新样本；优先响应数据，其次 SSR，其次 DOM。
- ISOLATED world 读不到页面的 `window.__INITIAL_STATE__`。MAIN world 在文档解析完成时通过 `MainWorldSsrEvent` 转发 SSR 状态，若状态尚未就绪则等到 `DOMContentLoaded`。ISOLATED 用 `ingestSsrState` 保存快照，只补充当前笔记接口缺失的字段。
- ISOLATED 内容脚本在 `document_start` 注入并尽早注册 `message` 监听，避免漏掉页面加载早期的笔记接口响应。

### 4.2 取证管线（`src/capture/index.ts`，模块 B）

```ts
export interface CaptureImagesInput {
  tabId: number;
  note: NoteSample;
  options: ImageOptions;
}

export async function captureImages(input: CaptureImagesInput): Promise<CapturedImage[]>;
```

- 顺序：原图 URL 直拉 → `captureVisibleTab` 裁剪兜底。元素画布截取需要内容脚本协作且收益有限，v1 不做。
- 输出统一为 JPEG data URL，长边不超过 `options.longEdge`，最多 `options.maxImages` 张。
- 单张失败不终止整批；全部失败抛 `CAPTURE_FAILED`。
- 纯数学函数（裁剪、缩放、文件名）单独导出并测试。
- `captureVisibleTab` 截取的是窗口的**活动标签页**；后台在取证前必须确保目标笔记标签页处于活动状态，否则会截到其他页面。

### 4.3 模型与蓝图（`src/llm/index.ts` + `src/blueprint/index.ts`，模块 C）

```ts
// llm
export async function probeEndpoint(config: EndpointConfig): Promise<ProbeResult>;
export async function requestJson(
  config: EndpointConfig,
  messages: ChatMessage[],
): Promise<unknown>;

// blueprint
export function buildMessages(capture: CaptureResult): ChatMessage[];
export function parseBlueprint(raw: unknown): Blueprint;
export function renderMarkdown(blueprint: Blueprint): string;
export function buildAgentInstructions(blueprint: Blueprint): string;
export function sanitizeFilename(name: string): string;
export async function decodeCapture(
  config: EndpointConfig,
  capture: CaptureResult,
): Promise<Blueprint>;
```

- `probeEndpoint` 发送一张色块图，核对返回的颜色顺序，失败抛 `PROBE_FAILED`。
- 解码前确认首张取证图片是封面。蓝图的 `sample` 使用取证数据，`carousel` 必须与实际输入张数相同，按取证顺序从 1 连续编号。
- `decodeCapture` = `buildMessages` → `requestJson` → `parseBlueprint`；校验失败时带错误信息重试一次，仍失败抛 `INVALID_BLUEPRINT`。
- `renderMarkdown` 与 `buildAgentInstructions` 是纯函数，输出稳定。
- `sanitizeFilename` 只保留 ASCII 字母、数字、下划线和短横线。

### 4.4 存储与导出（`src/storage/index.ts` + `src/export/index.ts`，模块 E）

```ts
// storage
export async function getSettings(): Promise<Settings>;
export async function saveSettings(settings: Settings): Promise<void>;
export async function listHistory(): Promise<HistoryEntry[]>;
export async function getHistory(id: string): Promise<HistoryEntry | null>;
export async function addHistory(entry: HistoryEntry): Promise<void>;
export async function clearHistory(): Promise<void>;

// export
export interface ExportBundle {
  note: NoteSample;
  images: CapturedImage[];
  blueprint: Blueprint;
  markdown: string;
  agentInstructions: string;
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null>;
export async function exportBundle(
  bundle: ExportBundle,
  dir: FileSystemDirectoryHandle,
): Promise<void>;
export async function copyMarkdown(markdown: string): Promise<void>;
```

- 设置与历史存 `chrome.storage.local`；历史上限 `HISTORY_LIMIT`，不存图片。
- 目录由用户在导出时通过 `showDirectoryPicker` 选择，不持久化句柄；取消选择时只复制 Markdown。
- 素材包结构：`inspiredecode_<noteId>/images/01.jpg`…、`contact_sheet.jpg`、`blueprint.md`、`blueprint.json`、`agent-instructions.md`。

### 4.5 后台编排（`src/runtime/router.ts` + `src/entrypoints/background.ts`，模块 E）

```ts
export function registerRuntimeHandlers(): void;
```

消息处理：

| 消息 | 行为 |
|---|---|
| `capture:all` | 找当前活动标签 → 向内容脚本发 `capture:note` → 调 `captureImages` → 返回 `CaptureResult` |
| `decode:start` | 调 `decodeCapture` → `renderMarkdown` → `addHistory` → 返回 `{ blueprint, markdown }` |
| `endpoint:probe` | 调 `probeEndpoint` |
| `settings:get` / `settings:save` | 读写设置 |
| `history:list` / `history:get` / `history:clear` | 读写历史 |
| `panel:open` | 打开侧边栏（优先 `chrome.sidePanel.open`，失败时提示点工具栏图标） |

所有处理器捕获异常并返回 `{ ok: false, error: toAppErrorShape(error) }`。

## 5. 关键数据流

### 5.1 取证

```
Side Panel ──capture:all──► Background ──capture:note──► Content (isolated)
                                                     │
                                                     ├─ NoteCollector.getLatest()
                                                     │    ▲
                                                     │    ├─ Content (MAIN) 拦截 fetch/XHR
                                                     │    │     via window.postMessage
                                                     │    └─ Content (MAIN) 转发 SSR 状态
                                                     │          (DOMContentLoaded 后一次)
                                                     ▼
Background ◄── NoteSample ── Content
   │
   ├─ captureImages(note, tabId, options)
   ▼
Side Panel ◄── CaptureResult
```

### 5.2 解码

```
Side Panel ──decode:start──► Background
                               ├─ buildMessages(capture)
                               ├─ requestJson(endpoint)
                               ├─ parseBlueprint + 一次修复重试
                               ├─ renderMarkdown
                               └─ addHistory
Side Panel ◄── { blueprint, markdown }
```

### 5.3 导出

```
User click ──► Side Panel: pickDirectory() [用户手势]
                 ├─ 有目录：exportBundle(...) → 写入素材包
                 └─ 无目录：copyMarkdown(markdown)
```

## 6. 文件归属

```
src/
├─ shared/                    框架
├─ adapters/xiaohongshu/      模块 A
├─ capture/                   模块 B
├─ llm/                       模块 C
├─ blueprint/                 模块 C
├─ storage/                   模块 E
├─ export/                    模块 E
├─ runtime/                   模块 E
└─ entrypoints/
   ├─ background.ts           模块 E（框架提供骨架）
   ├─ content.ts              模块 A（框架提供骨架）
   ├─ content-main.ts         模块 A（框架提供骨架）
   └─ sidepanel/              模块 D（框架提供最小壳）
```

模块代理只改自己归属的目录；需要改 `src/shared/`、`package.json`、manifest 时先报告。

> WXT 0.21 不识别 `content-main.ts` 作为内容脚本入口，因此该文件按 unlisted script 构建，并在 `wxt.config.ts` 的 manifest 中显式注册为 MAIN world、`document_start` 内容脚本。修改该入口时不要删除这段显式注册。

## 7. 开发与合并流程

1. 框架代理在主仓实现 Shell、共享契约、模块桩与最小可构建 UI，`typecheck` / `build` / `test` 通过。
2. 主代理审核并提交框架。
3. 每个模块代理在独立 worktree 中从框架提交点开发，提交到自己的分支。
4. 每个模块完成后：主代理审核代码；另起测试代理在模块分支上运行测试与边界检查。
5. 审核与测试通过后合并到 `main`，删除对应 worktree。
6. 全部合并后跑集成检查：`npm install`、`npm run typecheck`、`npm test`、`npm run build`，并由集成测试代理复核 manifest 与关键流程。

## 8. 验收标准

### 框架

- `npm run typecheck`、`npm test`、`npm run build` 通过。
- manifest 含 `storage`、`sidePanel`、`<all_urls>`；侧边栏与两个内容脚本入口存在。
- 所有模块桩签名与本文一致。

### 模块 A

- 用固定响应 fixture 能从 `note_card` 解析出完整 `NoteSample`。
- MAIN 世界拦截器通过 `window.postMessage` 发出 `MainWorldResponseEvent`。
- 内容脚本响应 `capture:note`，返回最新样本或 `NOT_SUPPORTED_PAGE`。
- 悬浮按钮与拾取遮罩可用，样式不污染页面。

### 模块 B

- 原图直拉成功时返回原始尺寸缩放图；失败时截屏兜底。
- 尊重 `maxImages`、`longEdge`、`jpegQuality`。
- 部分失败返回其余图片；全部失败抛 `CAPTURE_FAILED`。
- 裁剪/缩放/文件名纯函数有单测。

### 模块 C

- 探针使用小图并返回模型名与延迟。
- 蓝图提示词包含图文四步法字段：硬数据、网格坐标、瑕疵、模板分流、目标模型限制。
- 非法 JSON 触发一次重试；仍非法抛 `INVALID_BLUEPRINT`。
- Markdown 与 agent 指令渲染稳定；文件名 ASCII 化。

### 模块 D

- 设置表单保存/读取端点与图片选项，探针状态可见。
- 取证与解码有进度与错误态。
- 蓝图按诊断/轮播/文案/执行清单展示；复制整份、单条提示词、JSON 可用。
- 历史可查看与清除；导出入口在有/无目录时行为正确。
- 不直接调用模型或抓取 API，只走消息。

### 模块 E

- 所有 `RuntimeMessage` 有处理器，错误统一返回 `AppErrorShape`。
- `capture:all` 正确编排内容脚本与取证管线。
- 历史上限与清除生效；设置持久化。
- 素材包文件名与目录结构符合约定；每次导出由用户手势选择目录，不依赖持久化句柄。
- 使用 mock 的 `chrome`/文件系统做单测。
