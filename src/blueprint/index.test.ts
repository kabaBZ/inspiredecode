import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAgentInstructions,
  buildMessages,
  decodeCapture,
  parseBlueprint,
  renderMarkdown,
  sanitizeFilename,
} from './index';
import {
  AppError,
  type Blueprint,
  type CaptureResult,
  type ChatContentPart,
  type EndpointConfig,
} from '../shared';

function makeBlueprint(): Blueprint {
  return {
    version: '1.0',
    sample: {
      platform: 'xiaohongshu',
      url: 'https://www.xiaohongshu.com/explore/abc',
      imageCount: 1,
      tags: ['秋季穿搭', '通勤'],
      stats: { likes: 1200, collects: 300, comments: 42 },
    },
    diagnosis: {
      hook: '三套通勤穿搭一次看完',
      audience: '25-35 岁通勤女性',
      emotion: '轻盈、可信',
      whyItWorks: '封面用全身镜构图，首图即给出完整结果',
      commentBait: '你最喜欢第几套？',
    },
    carousel: [
      {
        index: 1,
        role: '封面',
        composition: '全身镜前站姿，主体居中偏左，视线看镜头',
        grid: { subjectTopPct: 12, subjectHeightPct: 78, textBlocks: ['左上角标题'] },
        onImageText: '通勤穿搭合集',
        promptZh: '35mm 镜头，平视机位，单侧柔窗光 5200K，浅景深，主体占画高 78%',
        negative: '多余手指、穿模、文字乱码',
        layout: '标题置于左上角，留出下三分之一呼吸空间',
      },
    ],
    copy: {
      title: '三套通勤穿搭',
      body: '这周的通勤搭配都整理好了。',
      hashtags: ['#通勤穿搭', '#秋季'],
    },
    execution: ['核对每张图画幅与烧录文字', '按逐图提示词生成并统一排版'],
  };
}

function makeCapture(): CaptureResult {
  return {
    note: {
      platform: 'xiaohongshu',
      url: 'https://www.xiaohongshu.com/explore/abc',
      noteId: 'abc',
      title: '三套通勤穿搭',
      desc: '这周的通勤搭配都整理好了。',
      tags: ['通勤穿搭', '秋季'],
      author: { name: '测试作者' },
      stats: { likes: 1200, collects: 300 },
      comments: ['好看', '求链接'],
      images: [{ index: 1, url: 'https://img.example.com/1.jpg' }],
      capturedAt: '2026-12-13T00:00:00.000Z',
    },
    images: [
      { index: 1, dataUrl: 'data:image/jpeg;base64,AAAA', width: 1080, height: 1440 },
    ],
  };
}

const config: EndpointConfig = {
  baseUrl: 'https://api.example.com',
  apiKey: 'test-key',
  model: 'vision-model',
};

function completion(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('buildMessages', () => {
  it('encodes the four-step method in the system prompt', () => {
    const [system] = buildMessages(makeCapture());
    const text = String(system?.content);

    expect(text).toContain('硬数据');
    expect(text).toContain('10% 网格');
    expect(text).toContain('瑕疵');
    expect(text).toContain('模板分流');
    expect(text).toContain('人像特写');
    expect(text).toContain('穿搭全身');
    expect(text).toContain('产品静物');
    expect(text).toContain('拼图叙事');
    expect(text).toContain('文字海报');
    expect(text).toContain('目标模型限制');
    expect(text).toContain('可执行');
    expect(text).toContain('只输出严格 JSON');
  });

  it('includes note metadata, image order and high-detail data URLs', () => {
    const [, user] = buildMessages(makeCapture());
    const parts = user?.content as ChatContentPart[];

    expect(Array.isArray(parts)).toBe(true);

    const texts = parts
      .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
      .map((part) => part.text)
      .join('\n');
    expect(texts).toContain('图片数量：1');
    expect(texts).toContain('第 1 张图');
    expect(texts).toContain('只输出 JSON');

    const images = parts.filter((part) => part.type === 'image_url');
    expect(images).toHaveLength(1);
    expect(images[0]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,AAAA', detail: 'high' },
    });
  });
});

describe('parseBlueprint', () => {
  it('returns a valid blueprint', () => {
    const blueprint = makeBlueprint();
    expect(parseBlueprint(blueprint)).toEqual(blueprint);
  });

  it('rejects empty, duplicated and out-of-range carousel data', () => {
    const blueprint = makeBlueprint();
    const item = blueprint.carousel[0]!;
    for (const carousel of [[], [{ ...item, promptZh: '   ' }], [{ ...item, index: 2 }],
      [{ ...item, grid: { subjectHeightPct: 165 } }], [{ ...item, grid: { subjectTopPct: -1 } }]]) {
      expect(() => parseBlueprint({ ...blueprint, carousel })).toThrow('校验失败');
    }
    blueprint.sample.imageCount = 2;
    expect(() => parseBlueprint({ ...blueprint, carousel: [item, item] })).toThrow('校验失败');
  });

  it('throws INVALID_BLUEPRINT with issues for invalid structure', () => {
    const error = (() => {
      try {
        parseBlueprint({ version: '2.0' });
        return null;
      } catch (caught) {
        return caught;
      }
    })();

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('INVALID_BLUEPRINT');
    expect(Array.isArray((error as AppError).details)).toBe(true);
  });
});

describe('decodeCapture', () => {
  it('does not charge a request or promote an inner page when the cover is missing', async () => {
    const capture = makeCapture();
    capture.images[0]!.index = 2;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(decodeCapture(config, capture)).rejects.toMatchObject({ code: 'CAPTURE_FAILED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a missing card even when the model also reduces imageCount', async () => {
    const capture = makeCapture();
    capture.images.push({ ...capture.images[0]!, index: 3 });
    const fetchMock = vi.fn(async () => completion(JSON.stringify(makeBlueprint())));
    vi.stubGlobal('fetch', fetchMock);
    await expect(decodeCapture(config, capture)).rejects.toMatchObject({ code: 'INVALID_BLUEPRINT' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once with a repair message after a validation failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion(JSON.stringify({ version: '1.0' })))
      .mockResolvedValueOnce(completion(JSON.stringify(makeBlueprint())));
    vi.stubGlobal('fetch', fetchMock);

    const blueprint = await decodeCapture(config, makeCapture());

    const { tags, stats, url } = makeCapture().note;
    expect(blueprint).toEqual({ ...makeBlueprint(), sample: { platform: 'xiaohongshu', imageCount: 1, tags, stats, url } });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const init = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: unknown }> };
    expect(body.messages).toHaveLength(3);
    const repair = body.messages[2];
    expect(typeof repair?.content).toBe('string');
    expect(String(repair?.content)).toContain('结构校验');
    expect(String(repair?.content)).toContain('只输出一份合法 JSON');
  });

  it('retries once when the first output is not JSON', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion('抱歉，这次无法给出结构化结果'))
      .mockResolvedValueOnce(completion(JSON.stringify(makeBlueprint())));
    vi.stubGlobal('fetch', fetchMock);

    const blueprint = await decodeCapture(config, makeCapture());

    const { tags, stats, url } = makeCapture().note;
    expect(blueprint).toEqual({ ...makeBlueprint(), sample: { platform: 'xiaohongshu', imageCount: 1, tags, stats, url } });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const init = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: unknown }> };
    expect(body.messages).toHaveLength(3);
    expect(String(body.messages[2]?.content)).toContain('不是合法 JSON');
    expect(String(body.messages[2]?.content)).toContain('只输出一份合法 JSON');
  });

  it('throws INVALID_BLUEPRINT when both attempts are not JSON', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => completion('not json at all'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(decodeCapture(config, makeCapture())).rejects.toMatchObject({
      code: 'INVALID_BLUEPRINT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws INVALID_BLUEPRINT after the repair attempt also fails', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => completion(JSON.stringify({ version: '1.0' })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(decodeCapture(config, makeCapture())).rejects.toMatchObject({
      code: 'INVALID_BLUEPRINT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('renderMarkdown', () => {
  it('renders every required section and is stable', () => {
    const blueprint = makeBlueprint();
    const markdown = renderMarkdown(blueprint);

    expect(markdown).toContain('## 样本信息');
    expect(markdown).toContain('## 爆款诊断');
    expect(markdown).toContain('## 逐图轮播');
    expect(markdown).toContain('### 第 1 图 · 封面');
    expect(markdown).toContain('主体顶部 12%');
    expect(markdown).toContain('35mm 镜头');
    expect(markdown).toContain('## 文案');
    expect(markdown).toContain('三套通勤穿搭');
    expect(markdown).toContain('## 执行清单');
    expect(renderMarkdown(blueprint)).toBe(markdown);
  });
});

describe('buildAgentInstructions', () => {
  it('produces 1:1 replication and targeted rework instructions', () => {
    const instructions = buildAgentInstructions(makeBlueprint());

    expect(instructions).toContain('单条笔记 1:1 拆解复刻');
    expect(instructions).toContain('定向返工');
    expect(instructions).toContain('35mm 镜头');
    expect(instructions).toContain('核对每张图画幅与烧录文字');
    expect(instructions).toContain('三套通勤穿搭一次看完');
  });
});

describe('sanitizeFilename', () => {
  it('keeps only ASCII letters, digits, underscore and hyphen', () => {
    expect(sanitizeFilename('My_File-01')).toBe('My_File-01');
    expect(sanitizeFilename('a/b:c*d')).toBe('a-b-c-d');
    expect(sanitizeFilename('封面 图.png')).toBe('png');
  });

  it('collapses repeated symbols', () => {
    expect(sanitizeFilename('a---b')).toBe('a-b');
    expect(sanitizeFilename('a___b')).toBe('a_b');
    expect(sanitizeFilename('a - _ b')).toBe('a-_-b');
  });

  it('caps the length at 80 characters', () => {
    expect(sanitizeFilename('a'.repeat(200))).toHaveLength(80);
  });

  it('falls back to item when nothing usable remains', () => {
    expect(sanitizeFilename('')).toBe('item');
    expect(sanitizeFilename('中文')).toBe('item');
    expect(sanitizeFilename('---')).toBe('item');
  });
});
