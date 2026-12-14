import { describe, expect, it } from 'vitest';
import type { Blueprint, CaptureResult } from '../../shared';
import {
  assembleExportBundle,
  createDefaultSettings,
  draftToSettings,
  formatError,
  formatTimestamp,
  headersToText,
  parseHeadersJson,
  settingsToDraft,
} from './helpers';
import type { SettingsDraft } from './helpers';

const blueprint: Blueprint = {
  version: '1.0',
  sample: {
    platform: 'xiaohongshu',
    url: 'https://www.xiaohongshu.com/explore/abc',
    imageCount: 1,
    tags: ['穿搭'],
    stats: { likes: 10 },
  },
  diagnosis: {
    hook: '钩子',
    audience: '受众',
    emotion: '情绪',
    whyItWorks: '原因',
    commentBait: '互动',
  },
  carousel: [],
  copy: { title: '标题', body: '正文', hashtags: ['#穿搭'] },
  execution: ['步骤'],
};

const capture: CaptureResult = {
  note: {
    platform: 'xiaohongshu',
    url: 'https://www.xiaohongshu.com/explore/abc',
    noteId: 'abc',
    title: '笔记标题',
    desc: '描述',
    tags: ['穿搭'],
    author: { name: '作者' },
    stats: { likes: 10 },
    comments: [],
    images: [],
    capturedAt: '2026-01-01T00:00:00.000Z',
  },
  images: [{ index: 0, dataUrl: 'data:image/jpeg;base64,AA', width: 12, height: 16 }],
};

function validDraft(overrides: Partial<SettingsDraft> = {}): SettingsDraft {
  return {
    baseUrl: ' https://api.example.com/v1 ',
    apiKey: ' sk-test ',
    model: ' vision-model ',
    headersText: '{"X-Custom":"value"}',
    maxImages: '9',
    longEdge: '1024',
    jpegQuality: '0.8',
    ...overrides,
  };
}

describe('parseHeadersJson', () => {
  it('treats blank input as no custom headers', () => {
    expect(parseHeadersJson('')).toBeUndefined();
    expect(parseHeadersJson('   \n ')).toBeUndefined();
  });

  it('parses a string-to-string object', () => {
    expect(parseHeadersJson('{"X-Custom":"value","X-Trace":"1"}')).toEqual({
      'X-Custom': 'value',
      'X-Trace': '1',
    });
  });

  it('rejects invalid JSON', () => {
    expect(() => parseHeadersJson('{oops')).toThrow(/不是合法 JSON/);
  });

  it('rejects non-object JSON', () => {
    expect(() => parseHeadersJson('[1,2]')).toThrow(/必须是 JSON 对象/);
    expect(() => parseHeadersJson('null')).toThrow(/必须是 JSON 对象/);
    expect(() => parseHeadersJson('"text"')).toThrow(/必须是 JSON 对象/);
  });

  it('rejects non-string header values', () => {
    expect(() => parseHeadersJson('{"X-Custom":1}')).toThrow(/值必须是字符串/);
    expect(() => parseHeadersJson('{"X-Custom":{"nested":true}}')).toThrow(/值必须是字符串/);
  });
});

describe('formatError', () => {
  it('formats plain errors by message', () => {
    expect(formatError(new Error('boom'))).toBe('boom');
  });

  it('keeps the code for coded errors', () => {
    const coded = Object.assign(new Error('bad blueprint'), { code: 'INVALID_BLUEPRINT' });
    expect(formatError(coded)).toBe('[INVALID_BLUEPRINT] bad blueprint');
  });

  it('formats AppErrorShape-like objects', () => {
    expect(formatError({ code: 'PROBE_FAILED', message: '连接失败' })).toBe('[PROBE_FAILED] 连接失败');
  });

  it('falls back to string coercion', () => {
    expect(formatError('plain')).toBe('plain');
  });
});

describe('assembleExportBundle', () => {
  it('carries note, images, blueprint, markdown and agent instructions', () => {
    const bundle = assembleExportBundle(capture, blueprint, '# markdown', 'agent instructions');

    expect(bundle.note).toBe(capture.note);
    expect(bundle.images).toBe(capture.images);
    expect(bundle.blueprint).toBe(blueprint);
    expect(bundle.markdown).toBe('# markdown');
    expect(bundle.agentInstructions).toBe('agent instructions');
  });
});

describe('settings draft conversion', () => {
  it('provides defaults based on DEFAULT_OPTIONS', () => {
    expect(createDefaultSettings()).toEqual({
      endpoint: { baseUrl: '', apiKey: '', model: '' },
      options: { maxImages: 9, longEdge: 1024, jpegQuality: 0.8 },
    });
  });

  it('rejects missing model names and malformed endpoint addresses', () => {
    expect(() => draftToSettings(validDraft({ model: ' ' }))).toThrow('模型名称');
    expect(() => draftToSettings(validDraft({ baseUrl: 'https://' }))).toThrow('端点地址');
    expect(() => draftToSettings(validDraft({ baseUrl: 'example.test' }))).toThrow('端点地址');
  });

  it('trims endpoint fields and parses options', () => {
    const settings = draftToSettings(validDraft());

    expect(settings.endpoint).toEqual({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'vision-model',
      headers: { 'X-Custom': 'value' },
    });
    expect(settings.options).toEqual({ maxImages: 9, longEdge: 1024, jpegQuality: 0.8 });
  });

  it('omits headers when the textarea is empty', () => {
    const settings = draftToSettings(validDraft({ headersText: '' }));
    expect(settings.endpoint).not.toHaveProperty('headers');
  });

  it('rejects invalid numeric options', () => {
    expect(() => draftToSettings(validDraft({ maxImages: '0' }))).toThrow(/maxImages/);
    expect(() => draftToSettings(validDraft({ maxImages: '1.5' }))).toThrow(/maxImages/);
    expect(() => draftToSettings(validDraft({ longEdge: 'abc' }))).toThrow(/longEdge/);
    expect(() => draftToSettings(validDraft({ jpegQuality: '1.2' }))).toThrow(/jpegQuality/);
    expect(() => draftToSettings(validDraft({ jpegQuality: '0' }))).toThrow(/jpegQuality/);
  });

  it('round-trips settings into a draft', () => {
    const settings = draftToSettings(validDraft());
    const draft = settingsToDraft(settings);

    expect(draft.baseUrl).toBe('https://api.example.com/v1');
    expect(draft.headersText).toBe(JSON.stringify({ 'X-Custom': 'value' }, null, 2));
    expect(draft.maxImages).toBe('9');
    expect(draft.longEdge).toBe('1024');
    expect(draft.jpegQuality).toBe('0.8');
  });

  it('renders empty headers text when there are no headers', () => {
    expect(headersToText(undefined)).toBe('');
    expect(headersToText({})).toBe('');
    expect(headersToText({ A: 'b' })).toBe('{\n  "A": "b"\n}');
  });
});

describe('formatTimestamp', () => {
  it('returns the original value for invalid dates', () => {
    expect(formatTimestamp('not-a-date')).toBe('not-a-date');
  });

  it('formats a valid ISO timestamp', () => {
    expect(formatTimestamp('2026-01-01T00:00:00.000Z')).not.toBe('2026-01-01T00:00:00.000Z');
  });
});
