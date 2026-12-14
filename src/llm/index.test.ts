import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeEndpoint, requestJson } from './index';
import { AppError, type EndpointConfig } from '../shared';

const config: EndpointConfig = {
  baseUrl: 'https://api.example.com',
  apiKey: 'test-key',
  model: 'vision-model',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function completion(content: string): Response {
  return jsonResponse({ model: 'returned-model', choices: [{ message: { content } }] });
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>, index: number): Record<string, unknown> {
  const init = fetchMock.mock.calls[index]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

function urlOf(fetchMock: ReturnType<typeof vi.fn>, index: number): string {
  return String(fetchMock.mock.calls[index]?.[0]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('probeEndpoint', () => {
  it('sends a small image and returns the model and latency', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ model: 'returned-model', choices: [{ message: { content: 'BRG' } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await probeEndpoint(config);

    expect(result.model).toBe('returned-model');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(urlOf(fetchMock, 0)).toBe('https://api.example.com/v1/chat/completions');

    const body = bodyOf(fetchMock, 0);
    expect(body.max_tokens).toBe(8);
    const parts = (body.messages as Array<{ content: Array<Record<string, unknown>> }>)[0]
      ?.content;
    expect(parts?.some((part) => part.type === 'text')).toBe(true);
    expect(parts?.some((part) => part.type === 'image_url')).toBe(true);
  });

  it('falls back to the configured model when the response omits it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'BRG' } }] })),
    );

    const result = await probeEndpoint(config);

    expect(result.model).toBe('vision-model');
  });

  it.each(['OK', '无法读取图片', 'RGB'])('rejects an unverified visual response %s', async (text) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(completion(text)));
    await expect(probeEndpoint(config)).rejects.toMatchObject({ code: 'PROBE_FAILED' });
  });

  it('throws PROBE_FAILED when a 200 response has no choices', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ choices: [] })));

    await expect(probeEndpoint(config)).rejects.toMatchObject({ code: 'PROBE_FAILED' });
  });

  it('throws PROBE_FAILED when a 200 response has empty content', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: '   ' } }] })),
    );

    await expect(probeEndpoint(config)).rejects.toMatchObject({ code: 'PROBE_FAILED' });
  });

  it('throws PROBE_FAILED on network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));

    await expect(probeEndpoint(config)).rejects.toMatchObject({
      name: 'AppError',
      code: 'PROBE_FAILED',
    });
  });

  it('throws PROBE_FAILED on non-2xx responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'nope' }, 500)));

    const error = await probeEndpoint(config).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('PROBE_FAILED');
  });
});

describe('requestJson', () => {
  it('parses JSON wrapped in a markdown fence and sends response_format', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion('```json\n{"a":1}\n```'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await requestJson(config, [{ role: 'user', content: 'hi' }]);

    expect(result).toEqual({ a: 1 });
    expect(bodyOf(fetchMock, 0).response_format).toEqual({ type: 'json_object' });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer test-key');
  });

  it('normalizes baseUrl with and without /v1 and a full path', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion('{}'));
    vi.stubGlobal('fetch', fetchMock);

    await requestJson(config, []);
    await requestJson({ ...config, baseUrl: 'https://api.example.com/v1/' }, []);
    await requestJson(
      { ...config, baseUrl: 'https://api.example.com/v1/chat/completions' },
      [],
    );

    expect(urlOf(fetchMock, 0)).toBe('https://api.example.com/v1/chat/completions');
    expect(urlOf(fetchMock, 1)).toBe('https://api.example.com/v1/chat/completions');
    expect(urlOf(fetchMock, 2)).toBe('https://api.example.com/v1/chat/completions');
  });

  it('retries without response_format when the endpoint rejects it with 400', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'unsupported' }, 400))
      .mockResolvedValueOnce(completion('{"ok":true}'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await requestJson(config, [{ role: 'user', content: 'hi' }]);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchMock, 0).response_format).toBeDefined();
    expect(bodyOf(fetchMock, 1).response_format).toBeUndefined();
  });

  it('also retries when the endpoint rejects with 422', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'unsupported' }, 422))
      .mockResolvedValueOnce(completion('{"ok":true}'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestJson(config, [])).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws MODEL_ERROR on non-2xx responses that do not trigger a retry', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: 'down' }, 503));
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestJson(config, [])).rejects.toMatchObject({ code: 'MODEL_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws MODEL_ERROR when the assistant content is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(completion('not json')));

    await expect(requestJson(config, [])).rejects.toMatchObject({ code: 'MODEL_ERROR' });
  });

  it('throws MODEL_ERROR when the response has no message content', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: {} }] })),
    );

    await expect(requestJson(config, [])).rejects.toMatchObject({ code: 'MODEL_ERROR' });
  });
});
