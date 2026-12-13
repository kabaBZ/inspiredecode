import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  tabsQuery: vi.fn(),
  tabsSendMessage: vi.fn(),
  addListener: vi.fn(),
  sidePanelOpen: vi.fn(),
  captureImages: vi.fn(),
  decodeCapture: vi.fn(),
  renderMarkdown: vi.fn(),
  probeEndpoint: vi.fn(),
  isSupportedPage: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  listHistory: vi.fn(),
  getHistory: vi.fn(),
  addHistory: vi.fn(),
  clearHistory: vi.fn(),
}));

vi.mock('wxt/browser', () => ({
  browser: {
    tabs: {
      query: mocks.tabsQuery,
      sendMessage: mocks.tabsSendMessage,
    },
    runtime: {
      onMessage: {
        addListener: mocks.addListener,
      },
    },
    sidePanel: {
      open: mocks.sidePanelOpen,
    },
  },
}));

vi.mock('../adapters/xiaohongshu', () => ({
  isSupportedPage: mocks.isSupportedPage,
}));

vi.mock('../capture', () => ({
  captureImages: mocks.captureImages,
}));

vi.mock('../blueprint', () => ({
  decodeCapture: mocks.decodeCapture,
  renderMarkdown: mocks.renderMarkdown,
}));

vi.mock('../llm', () => ({
  probeEndpoint: mocks.probeEndpoint,
}));

vi.mock('../storage', () => ({
  addHistory: mocks.addHistory,
  clearHistory: mocks.clearHistory,
  getHistory: mocks.getHistory,
  getSettings: mocks.getSettings,
  listHistory: mocks.listHistory,
  saveSettings: mocks.saveSettings,
}));

import { AppError } from '../shared';
import type {
  Blueprint,
  CaptureResult,
  CapturedImage,
  NoteSample,
  RuntimeMessage,
  RuntimeResponse,
  Settings,
} from '../shared';
import { registerRuntimeHandlers } from './router';

const NOTE: NoteSample = {
  platform: 'xiaohongshu',
  url: 'https://www.xiaohongshu.com/explore/note-1',
  noteId: 'note-1',
  title: '标题',
  desc: '正文',
  tags: ['话题'],
  author: { name: '作者' },
  stats: { likes: 1 },
  comments: [],
  images: [],
  capturedAt: '2026-12-13T00:00:00.000Z',
};

const IMAGES: CapturedImage[] = [
  { index: 0, dataUrl: 'data:image/jpeg;base64,AAAA', width: 400, height: 300 },
];

const CAPTURE: CaptureResult = { note: NOTE, images: IMAGES };

const SETTINGS: Settings = {
  endpoint: { baseUrl: 'https://api.example.com', apiKey: 'sk-test', model: 'vision' },
  options: { maxImages: 9, longEdge: 1024, jpegQuality: 0.8 },
};

const BLUEPRINT: Blueprint = {
  version: '1.0',
  sample: { platform: 'xiaohongshu', url: NOTE.url, imageCount: 1, tags: ['话题'], stats: {} },
  diagnosis: { hook: 'h', audience: 'a', emotion: 'e', whyItWorks: 'w', commentBait: 'c' },
  carousel: [],
  copy: { title: 't', body: 'b', hashtags: [] },
  execution: [],
};

type Listener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response: RuntimeResponse) => void,
) => boolean | undefined;

function register(): Listener {
  registerRuntimeHandlers();
  const listener = mocks.addListener.mock.calls.at(-1)?.[0] as Listener | undefined;
  if (!listener) throw new Error('runtime listener was not registered');
  return listener;
}

function dispatch(listener: Listener, message: RuntimeMessage): Promise<RuntimeResponse> {
  return new Promise((resolve) => {
    const returned = listener(message, {}, resolve);
    expect(returned).toBe(true);
  });
}

describe('runtime router', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.isSupportedPage.mockReturnValue(true);
    mocks.tabsQuery.mockResolvedValue([{ id: 7, url: NOTE.url }]);
  });

  it('ignores messages that are not RuntimeMessage values', () => {
    const listener = register();
    const sendResponse = vi.fn();

    expect(listener({ type: 'unknown' }, {}, sendResponse)).toBeUndefined();
    expect(listener('capture:all', {}, sendResponse)).toBeUndefined();
    expect(listener(null, {}, sendResponse)).toBeUndefined();
    expect(mocks.tabsQuery).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('capture:all orchestrates the content script and capture pipeline', async () => {
    const listener = register();
    mocks.tabsSendMessage.mockResolvedValue({ ok: true, data: NOTE });
    mocks.captureImages.mockResolvedValue(IMAGES);

    const response = await dispatch(listener, { type: 'capture:all', options: SETTINGS.options });

    expect(response).toEqual({ ok: true, data: CAPTURE });
    expect(mocks.tabsQuery).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(mocks.isSupportedPage).toHaveBeenCalledWith(NOTE.url);
    expect(mocks.tabsSendMessage).toHaveBeenCalledWith(7, { type: 'capture:note' });
    expect(mocks.captureImages).toHaveBeenCalledWith({
      tabId: 7,
      note: NOTE,
      options: SETTINGS.options,
    });
  });

  it('capture:all rejects unsupported pages before messaging the tab', async () => {
    const listener = register();
    mocks.isSupportedPage.mockReturnValue(false);
    mocks.tabsQuery.mockResolvedValue([{ id: 7, url: 'https://example.com/explore/note-1' }]);

    const response = await dispatch(listener, { type: 'capture:all', options: SETTINGS.options });

    expect(response).toMatchObject({ ok: false, error: { code: 'NOT_SUPPORTED_PAGE' } });
    expect(mocks.tabsSendMessage).not.toHaveBeenCalled();
    expect(mocks.captureImages).not.toHaveBeenCalled();
  });

  it('capture:all rejects when there is no active tab', async () => {
    const listener = register();
    mocks.tabsQuery.mockResolvedValue([]);

    const response = await dispatch(listener, { type: 'capture:all', options: SETTINGS.options });

    expect(response).toMatchObject({ ok: false, error: { code: 'NOT_SUPPORTED_PAGE' } });
  });

  it('capture:all forwards a content-script error response', async () => {
    const listener = register();
    mocks.tabsSendMessage.mockResolvedValue({
      ok: false,
      error: { code: 'NOT_SUPPORTED_PAGE', message: '不是笔记页' },
    });

    const response = await dispatch(listener, { type: 'capture:all', options: SETTINGS.options });

    expect(response).toMatchObject({
      ok: false,
      error: { code: 'NOT_SUPPORTED_PAGE', message: '不是笔记页' },
    });
    expect(mocks.captureImages).not.toHaveBeenCalled();
  });

  it('capture:all reports CAPTURE_FAILED when the content script is unreachable', async () => {
    const listener = register();
    mocks.tabsSendMessage.mockRejectedValue(new Error('Could not establish connection'));

    const response = await dispatch(listener, { type: 'capture:all', options: SETTINGS.options });

    expect(response).toMatchObject({
      ok: false,
      error: { code: 'CAPTURE_FAILED', details: 'Could not establish connection' },
    });
  });

  it('decode:start renders markdown and records history', async () => {
    const listener = register();
    mocks.decodeCapture.mockResolvedValue(BLUEPRINT);
    mocks.renderMarkdown.mockReturnValue('# blueprint');
    mocks.addHistory.mockResolvedValue(undefined);

    const response = await dispatch(listener, {
      type: 'decode:start',
      capture: CAPTURE,
      settings: SETTINGS,
    });

    expect(response).toEqual({ ok: true, data: { blueprint: BLUEPRINT, markdown: '# blueprint' } });
    expect(mocks.decodeCapture).toHaveBeenCalledWith(SETTINGS.endpoint, CAPTURE);
    expect(mocks.renderMarkdown).toHaveBeenCalledWith(BLUEPRINT);

    const entry = mocks.addHistory.mock.calls[0]?.[0] as {
      id: string;
      createdAt: string;
      note: NoteSample;
      blueprint: Blueprint;
      markdown: string;
    };
    expect(entry).toMatchObject({ note: NOTE, blueprint: BLUEPRINT, markdown: '# blueprint' });
    expect(entry.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(Number.isNaN(Date.parse(entry.createdAt))).toBe(false);
  });

  it('decode:start returns the model error without recording history', async () => {
    const listener = register();
    mocks.decodeCapture.mockRejectedValue(new AppError('MODEL_ERROR', '模型调用失败'));

    const response = await dispatch(listener, {
      type: 'decode:start',
      capture: CAPTURE,
      settings: SETTINGS,
    });

    expect(response).toMatchObject({ ok: false, error: { code: 'MODEL_ERROR' } });
    expect(mocks.addHistory).not.toHaveBeenCalled();
  });

  it('endpoint:probe returns the probe result', async () => {
    const listener = register();
    mocks.probeEndpoint.mockResolvedValue({ model: 'vision', latencyMs: 120 });

    const response = await dispatch(listener, {
      type: 'endpoint:probe',
      config: SETTINGS.endpoint,
    });

    expect(response).toEqual({ ok: true, data: { model: 'vision', latencyMs: 120 } });
    expect(mocks.probeEndpoint).toHaveBeenCalledWith(SETTINGS.endpoint);
  });

  it('settings:get returns stored settings', async () => {
    const listener = register();
    mocks.getSettings.mockResolvedValue(SETTINGS);

    const response = await dispatch(listener, { type: 'settings:get' });

    expect(response).toEqual({ ok: true, data: SETTINGS });
  });

  it('settings:save persists and echoes the settings', async () => {
    const listener = register();
    mocks.saveSettings.mockResolvedValue(undefined);

    const response = await dispatch(listener, { type: 'settings:save', settings: SETTINGS });

    expect(response).toEqual({ ok: true, data: SETTINGS });
    expect(mocks.saveSettings).toHaveBeenCalledWith(SETTINGS);
  });

  it('history:list returns stored entries', async () => {
    const listener = register();
    const entries = [{ id: 'a' }];
    mocks.listHistory.mockResolvedValue(entries);

    const response = await dispatch(listener, { type: 'history:list' });

    expect(response).toEqual({ ok: true, data: entries });
  });

  it('history:get returns one entry or null', async () => {
    const listener = register();
    mocks.getHistory.mockResolvedValue(null);

    const response = await dispatch(listener, { type: 'history:get', id: 'missing' });

    expect(response).toEqual({ ok: true, data: null });
    expect(mocks.getHistory).toHaveBeenCalledWith('missing');
  });

  it('history:clear clears and acknowledges', async () => {
    const listener = register();
    mocks.clearHistory.mockResolvedValue(undefined);

    const response = await dispatch(listener, { type: 'history:clear' });

    expect(response).toEqual({ ok: true, data: { cleared: true } });
    expect(mocks.clearHistory).toHaveBeenCalledTimes(1);
  });

  it('panel:open opens the side panel on the active tab', async () => {
    const listener = register();
    mocks.sidePanelOpen.mockResolvedValue(undefined);

    const response = await dispatch(listener, { type: 'panel:open' });

    expect(response).toEqual({ ok: true, data: { opened: true } });
    expect(mocks.sidePanelOpen).toHaveBeenCalledWith({ tabId: 7 });
  });

  it('panel:open reports PERMISSION_DENIED and points to the toolbar icon', async () => {
    const listener = register();
    mocks.sidePanelOpen.mockRejectedValue(new Error('must be called from a user gesture'));

    const response = await dispatch(listener, { type: 'panel:open' });

    expect(response).toMatchObject({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: expect.stringContaining('工具栏图标') },
    });
  });
});
