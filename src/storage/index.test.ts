import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: mocks.get,
        set: mocks.set,
        remove: mocks.remove,
      },
    },
  },
}));

import type { HistoryEntry, Settings } from '../shared';
import { DEFAULT_OPTIONS, HISTORY_LIMIT } from '../shared';
import {
  HISTORY_KEY,
  SETTINGS_KEY,
  addHistory,
  clearHistory,
  getDirectoryHandle,
  getHistory,
  getSettings,
  listHistory,
  mergeHistory,
  normalizeSettings,
  saveDirectoryHandle,
  saveSettings,
} from './index';

const SETTINGS: Settings = {
  endpoint: { baseUrl: 'https://api.example.com', apiKey: 'sk-test', model: 'vision' },
  options: { maxImages: 4, longEdge: 768, jpegQuality: 0.6 },
};

function makeEntry(id: string): HistoryEntry {
  return {
    id,
    createdAt: '2026-12-13T00:00:00.000Z',
    note: {
      platform: 'xiaohongshu',
      url: `https://www.xiaohongshu.com/explore/${id}`,
      noteId: id,
      title: '标题',
      desc: '正文',
      tags: ['话题'],
      author: { name: '作者' },
      stats: { likes: 1 },
      comments: [],
      images: [],
      capturedAt: '2026-12-13T00:00:00.000Z',
    },
    blueprint: {
      version: '1.0',
      sample: {
        platform: 'xiaohongshu',
        url: `https://www.xiaohongshu.com/explore/${id}`,
        imageCount: 0,
        tags: [],
        stats: {},
      },
      diagnosis: {
        hook: 'h',
        audience: 'a',
        emotion: 'e',
        whyItWorks: 'w',
        commentBait: 'c',
      },
      carousel: [],
      copy: { title: 't', body: 'b', hashtags: [] },
      execution: [],
    },
    markdown: '# md',
  };
}

describe('storage', () => {
  let store: Record<string, unknown>;

  beforeEach(() => {
    store = {};
    mocks.get.mockReset().mockImplementation(async (key: string) => ({ [key]: store[key] }));
    mocks.set
      .mockReset()
      .mockImplementation(async (patch: Record<string, unknown>) => Object.assign(store, patch));
    mocks.remove.mockReset().mockImplementation(async (key: string) => {
      delete store[key];
    });
  });

  it('returns defaults when nothing is stored', async () => {
    await expect(getSettings()).resolves.toEqual({
      endpoint: { baseUrl: '', apiKey: '', model: '' },
      options: DEFAULT_OPTIONS,
    });
  });

  it('reads persisted settings', async () => {
    store[SETTINGS_KEY] = SETTINGS;

    await expect(getSettings()).resolves.toEqual(SETTINGS);
    expect(mocks.get).toHaveBeenCalledWith(SETTINGS_KEY);
  });

  it('merges partial stored settings over the defaults', () => {
    expect(
      normalizeSettings({
        endpoint: { model: 'vision' },
        options: { maxImages: 2 },
      }),
    ).toEqual({
      endpoint: { baseUrl: '', apiKey: '', model: 'vision' },
      options: { ...DEFAULT_OPTIONS, maxImages: 2 },
    });
  });

  it('ignores malformed stored values', () => {
    expect(normalizeSettings({ endpoint: 'nope', options: { maxImages: 'many' } })).toEqual({
      endpoint: { baseUrl: '', apiKey: '', model: '' },
      options: DEFAULT_OPTIONS,
    });
  });

  it('persists settings under the storage key', async () => {
    await saveSettings(SETTINGS);

    expect(store[SETTINGS_KEY]).toEqual(SETTINGS);
    expect(mocks.set).toHaveBeenCalledWith({ [SETTINGS_KEY]: SETTINGS });
  });

  it('returns an empty history when nothing is stored', async () => {
    await expect(listHistory()).resolves.toEqual([]);
  });

  it('prepends new entries and de-duplicates by id', () => {
    const existing = [makeEntry('a'), makeEntry('b')];

    expect(mergeHistory(existing, makeEntry('c')).map((entry) => entry.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(mergeHistory(existing, makeEntry('a')).map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('caps history at HISTORY_LIMIT and keeps the newest entry', async () => {
    store[HISTORY_KEY] = Array.from({ length: HISTORY_LIMIT }, (_, index) =>
      makeEntry(String(index)),
    );

    await addHistory(makeEntry('new'));

    const history = store[HISTORY_KEY] as HistoryEntry[];
    expect(history).toHaveLength(HISTORY_LIMIT);
    expect(history[0]?.id).toBe('new');
    expect(history.at(-1)?.id).toBe(String(HISTORY_LIMIT - 2));
  });

  it('finds a history entry by id or returns null', async () => {
    store[HISTORY_KEY] = [makeEntry('a'), makeEntry('b')];

    await expect(getHistory('b')).resolves.toMatchObject({ id: 'b' });
    await expect(getHistory('missing')).resolves.toBeNull();
  });

  it('clears history by removing the storage key', async () => {
    store[HISTORY_KEY] = [makeEntry('a')];

    await clearHistory();

    expect(store[HISTORY_KEY]).toBeUndefined();
    expect(mocks.remove).toHaveBeenCalledWith(HISTORY_KEY);
  });

  it('surfaces storage failures as STORAGE_ERROR', async () => {
    mocks.get.mockRejectedValueOnce(new Error('quota exceeded'));

    await expect(getSettings()).rejects.toMatchObject({
      code: 'STORAGE_ERROR',
      message: '存储读写失败',
      details: 'quota exceeded',
    });
  });

  it('wraps history read failures as STORAGE_ERROR', async () => {
    mocks.get.mockRejectedValueOnce(new Error('disk'));

    await expect(listHistory()).rejects.toMatchObject({ code: 'STORAGE_ERROR' });
  });

  it('reports STORAGE_ERROR when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);

    try {
      await expect(getDirectoryHandle()).rejects.toMatchObject({ code: 'STORAGE_ERROR' });
      await expect(
        saveDirectoryHandle({} as FileSystemDirectoryHandle),
      ).rejects.toMatchObject({ code: 'STORAGE_ERROR' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
