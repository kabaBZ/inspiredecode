import { DEFAULT_OPTIONS } from '../../shared';
import type { EndpointConfig, ImageOptions, Settings } from '../../shared';
import type { ExportBundle } from '../../export';

/** 表单草稿：数字字段保留字符串，便于用户编辑，保存时再校验。 */
export interface SettingsDraft {
  baseUrl: string;
  apiKey: string;
  model: string;
  headersText: string;
  maxImages: string;
  longEdge: string;
  jpegQuality: string;
}

export function createDefaultSettings(): Settings {
  return {
    endpoint: { baseUrl: '', apiKey: '', model: '' },
    options: { ...DEFAULT_OPTIONS },
  };
}

export function settingsToDraft(settings: Settings): SettingsDraft {
  return {
    baseUrl: settings.endpoint.baseUrl,
    apiKey: settings.endpoint.apiKey,
    model: settings.endpoint.model,
    headersText: headersToText(settings.endpoint.headers),
    maxImages: String(settings.options.maxImages),
    longEdge: String(settings.options.longEdge),
    jpegQuality: String(settings.options.jpegQuality),
  };
}

export function headersToText(headers?: Record<string, string>): string {
  return headers && Object.keys(headers).length > 0 ? JSON.stringify(headers, null, 2) : '';
}

/**
 * 解析自定义 headers 文本框。空文本表示不附加 headers。
 * 只接受「字符串 → 字符串」的普通对象，避免把非法值静默发给模型端点。
 */
export function parseHeadersJson(text: string): Record<string, string> | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`自定义 headers 不是合法 JSON：${messageOf(error)}`);
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('自定义 headers 必须是 JSON 对象');
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'string') {
      throw new Error(`自定义 headers 的值必须是字符串：${key}`);
    }
    headers[key] = value;
  }
  return headers;
}

export function draftToEndpoint(draft: SettingsDraft): EndpointConfig {
  const baseUrl = draft.baseUrl.trim();
  const model = draft.model.trim();
  if (!/^https?:\/\//i.test(baseUrl) || !URL.canParse(baseUrl)) {
    throw new Error('请填写以 https:// 或 http:// 开头的完整端点地址');
  }
  if (!model) throw new Error('请填写支持图片输入的模型名称');
  const headers = parseHeadersJson(draft.headersText);
  return {
    baseUrl,
    apiKey: draft.apiKey.trim(),
    model,
    ...(headers ? { headers } : {}),
  };
}

export function draftToOptions(draft: SettingsDraft): ImageOptions {
  return {
    maxImages: parseInteger(draft.maxImages, 'maxImages', 1),
    longEdge: parseInteger(draft.longEdge, 'longEdge', 1),
    jpegQuality: parseQuality(draft.jpegQuality),
  };
}

export function draftToSettings(draft: SettingsDraft): Settings {
  return { endpoint: draftToEndpoint(draft), options: draftToOptions(draft) };
}

/** 侧边栏可读的错误文本：带错误码时保留错误码，便于定位。 */
export function formatError(error: unknown): string {
  if (isCodedError(error)) return `[${error.code}] ${error.message}`;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** 组装导出素材包；agentInstructions 由调用方用 buildAgentInstructions 生成。 */
export function assembleExportBundle(
  capture: { note: ExportBundle['note']; images: ExportBundle['images'] },
  blueprint: ExportBundle['blueprint'],
  markdown: string,
  agentInstructions: string,
): ExportBundle {
  return {
    note: capture.note,
    images: capture.images,
    blueprint,
    markdown,
    agentInstructions,
  };
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', { hour12: false });
}

function parseInteger(text: string, label: string, minimum: number): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${label} 必须是 >= ${minimum} 的整数`);
  }
  return value;
}

function parseQuality(text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > 1) {
    throw new Error('jpegQuality 必须是 0 到 1 之间的数字');
  }
  return value;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isCodedError(value: unknown): value is { code: string; message: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}
