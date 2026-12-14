import {
  AppError,
  type ChatMessage,
  type EndpointConfig,
  type ProbeResult,
} from '../shared';

/** 90 秒是慢速视觉模型完成一次多图请求的保守上限。 */
const REQUEST_TIMEOUT_MS = 90_000;

/** 120×48 PNG，从左到右为蓝、红、绿。只读文字的端点无法从提问中直接得到答案。 */
const PROBE_IMAGE_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAwCAIAAABVDSmEAAAAYUlEQVR42u3QgQkAQAwCMf39d27HKDy5BcQ0mVw06club+7mRaBBCzRo0AINWqBBgxZo0AINGrRAgxZo0KAFGrRAgwYt0KAFGjRogQYt0KBBCzRogQYNWqBBCzRo0AL9QQtfjANfrFCDmQAAAABJRU5ErkJggg==';

/**
 * 端点可能以三种形式配置：裸域名、带 /v1、或完整的 /chat/completions。
 * 统一解析成可请求的 chat completions URL。
 */
function resolveChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v\d+$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

function buildHeaders(config: EndpointConfig): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
    ...config.headers,
  };
}

async function postChat(
  config: EndpointConfig,
  payload: unknown,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(resolveChatCompletionsUrl(config.baseUrl), {
      method: 'POST',
      headers: buildHeaders(config),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.name === 'AbortError' ? '请求超时（90 秒）' : error.message;
  }
  return String(error);
}

async function readErrorBody(response: Response): Promise<string> {
  return response.text().catch((error: unknown) => describeError(error));
}

/** 返回 choices[0].message.content 的非空文本；结构不完整时返回 null。 */
function readMessageContent(data: unknown): string | null {
  const choices = (data as { choices?: unknown } | null)?.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: unknown } | undefined)?.message;
  const content = (message as { content?: unknown } | undefined)?.content;
  return typeof content === 'string' && content.trim() !== '' ? content : null;
}

function readAssistantContent(data: unknown): string {
  const content = readMessageContent(data);
  if (content === null) {
    throw new AppError('MODEL_ERROR', '模型响应缺少文本内容');
  }
  return content;
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (fenced?.[1] ?? trimmed).trim();
}

/** 标记“模型返回了文本但不是 JSON”，供上层决定是否做修复重试。 */
const INVALID_JSON_KIND = 'invalid-json';

function parseJsonContent(content: string): unknown {
  try {
    return JSON.parse(stripJsonFence(content)) as unknown;
  } catch (error) {
    throw new AppError('MODEL_ERROR', '模型输出不是合法 JSON', {
      kind: INVALID_JSON_KIND,
      reason: describeError(error),
      content: content.slice(0, 2_000),
    });
  }
}

/** 传输、HTTP、超时错误没有该标记，因此不会被修复重试。 */
export function isInvalidJsonError(error: unknown): boolean {
  if (!(error instanceof AppError) || error.code !== 'MODEL_ERROR') return false;
  const details = error.details;
  return (
    typeof details === 'object' &&
    details !== null &&
    (details as { kind?: unknown }).kind === INVALID_JSON_KIND
  );
}

export async function probeEndpoint(config: EndpointConfig): Promise<ProbeResult> {
  const startedAt = Date.now();
  const payload = {
    model: config.model,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: '从左到右识别图中三个色块。红用 R，绿用 G，蓝用 B。只回复三个字母，不加解释。' },
          { type: 'image_url', image_url: { url: PROBE_IMAGE_DATA_URL, detail: 'low' } },
        ],
      },
    ],
    max_tokens: 8,
  };

  let response: Response;
  try {
    response = await postChat(config, payload);
  } catch (error) {
    throw new AppError('PROBE_FAILED', `探针请求失败：${describeError(error)}`);
  }

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new AppError('PROBE_FAILED', `探针返回 HTTP ${response.status}`, body.slice(0, 500));
  }

  let data: unknown;
  try {
    data = (await response.json()) as unknown;
  } catch (error) {
    throw new AppError('PROBE_FAILED', `探针响应不是合法 JSON：${describeError(error)}`);
  }

  const content = readMessageContent(data);
  if (content === null) {
    throw new AppError('PROBE_FAILED', '探针响应缺少可用的模型文本输出');
  }
  if (content.replace(/[\s,，、。.!`]/g, '').toUpperCase() !== 'BRG') {
    throw new AppError('PROBE_FAILED', '未正确识别测试图的颜色顺序，请确认模型支持图片输入');
  }

  const returnedModel = (data as { model?: unknown } | null)?.model;
  const model =
    typeof returnedModel === 'string' && returnedModel !== '' ? returnedModel : config.model;

  return { model, latencyMs: Date.now() - startedAt };
}

export async function requestJson(
  config: EndpointConfig,
  messages: ChatMessage[],
): Promise<unknown> {
  const payload: Record<string, unknown> = {
    model: config.model,
    messages,
    response_format: { type: 'json_object' },
  };

  let response: Response;
  try {
    response = await postChat(config, payload);
  } catch (error) {
    throw new AppError('MODEL_ERROR', `请求模型失败：${describeError(error)}`);
  }

  // 部分 OpenAI-compatible 端点不认 response_format，会以 400/422 拒绝；去掉后重试一次。
  if (response.status === 400 || response.status === 422) {
    try {
      response = await postChat(config, { model: config.model, messages });
    } catch (error) {
      throw new AppError('MODEL_ERROR', `请求模型失败：${describeError(error)}`);
    }
  }

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new AppError('MODEL_ERROR', `模型接口返回 HTTP ${response.status}`, body.slice(0, 500));
  }

  let data: unknown;
  try {
    data = (await response.json()) as unknown;
  } catch (error) {
    throw new AppError('MODEL_ERROR', `模型响应不是合法 JSON：${describeError(error)}`);
  }

  return parseJsonContent(readAssistantContent(data));
}
