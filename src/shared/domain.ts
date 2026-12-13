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

export interface ImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

export interface NoteImage {
  index: number;
  url?: string;
  width?: number;
  height?: number;
  /** 当前视口坐标，供截屏兜底使用；页面滚动后可能失效。 */
  rect?: ImageRect;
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
