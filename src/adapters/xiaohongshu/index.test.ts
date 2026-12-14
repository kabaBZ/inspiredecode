import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNoteCollector, isNoteResponseUrl, isSupportedPage } from './index';

const FEED_URL = 'https://edith.xiaohongshu.com/api/sns/web/v1/feed';

function makeCollector() {
  return createNoteCollector();
}

const feedFixture = {
  data: {
    items: [
      {
        id: 'note-1',
        note_card: {
          note_id: 'note-1',
          title: '夏日三套基础款',
          desc: '第一套通勤，第二套约会，第三套度假。',
          tag_list: [{ name: '穿搭' }, { name: '夏季' }, { name: '穿搭' }],
          user: { user_id: 'user-1', nickname: '小灵感' },
          interact_info: {
            liked_count: '1.2万',
            collected_count: '345',
            comment_count: 12,
            share_count: '0',
          },
          image_list: [
            { url_default: 'https://sns-img.example/a.jpg', width: 1080, height: 1440 },
            {
              url_pre: 'https://sns-img.example/b.jpg',
              info_list: [
                { image_scene: 'WB_PRV', url: 'https://sns-img.example/b-prev.jpg' },
                { image_scene: 'WB_DFT', url: 'https://sns-img.example/b.jpg' },
              ],
            },
          ],
          comments: [{ content: '好看' }, '求链接'],
        },
      },
    ],
  },
};

describe('isSupportedPage', () => {
  it('accepts explore note pages', () => {
    expect(isSupportedPage('https://www.xiaohongshu.com/explore/abc123')).toBe(true);
    expect(isSupportedPage('https://www.xiaohongshu.com/explore/abc123?xsec_token=1#top')).toBe(true);
  });

  it('accepts discovery item note pages', () => {
    expect(isSupportedPage('https://www.xiaohongshu.com/discovery/item/abc123')).toBe(true);
  });

  it('rejects non-note pages, other hosts and insecure urls', () => {
    expect(isSupportedPage('https://www.xiaohongshu.com/explore')).toBe(false);
    expect(isSupportedPage('https://www.xiaohongshu.com/explore/')).toBe(false);
    expect(isSupportedPage('https://www.xiaohongshu.com/home')).toBe(false);
    expect(isSupportedPage('http://www.xiaohongshu.com/explore/abc123')).toBe(false);
    expect(isSupportedPage('https://example.com/explore/abc123')).toBe(false);
    expect(isSupportedPage('not a url')).toBe(false);
  });
});

describe('isNoteResponseUrl', () => {
  it('matches note and feed api responses', () => {
    expect(isNoteResponseUrl('https://edith.xiaohongshu.com/api/sns/web/v1/feed')).toBe(true);
    expect(isNoteResponseUrl('/api/sns/web/v1/note/abc', 'https://edith.xiaohongshu.com')).toBe(true);
  });

  it('ignores unrelated xiaohongshu apis', () => {
    expect(isNoteResponseUrl('https://edith.xiaohongshu.com/api/sns/web/v2/comment/page')).toBe(false);
    expect(isNoteResponseUrl('https://edith.xiaohongshu.com/api/sns/web/v1/user/me')).toBe(false);
  });
});

describe('NoteCollector.ingestResponse', () => {
  it('parses a full note_card from a feed response', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, feedFixture);
    const note = collector.getLatest();

    expect(note).not.toBeNull();
    expect(note?.platform).toBe('xiaohongshu');
    expect(note?.noteId).toBe('note-1');
    expect(note?.url).toBe('https://www.xiaohongshu.com/explore/note-1');
    expect(note?.title).toBe('夏日三套基础款');
    expect(note?.desc).toBe('第一套通勤，第二套约会，第三套度假。');
    expect(note?.tags).toEqual(['穿搭', '夏季']);
    expect(note?.author).toEqual({ id: 'user-1', name: '小灵感' });
    expect(note?.stats).toEqual({ likes: 12000, collects: 345, comments: 12, shares: 0 });
    expect(note?.comments).toEqual(['好看', '求链接']);
    expect(note?.images).toHaveLength(2);
    expect(note?.images[0]).toEqual({
      index: 1,
      url: 'https://sns-img.example/a.jpg',
      width: 1080,
      height: 1440,
    });
    expect(note?.images[1]?.index).toBe(2);
    expect(note?.images[1]?.url).toBe('https://sns-img.example/b.jpg');
    expect(Number.isNaN(Date.parse(note?.capturedAt ?? ''))).toBe(false);
  });

  it('uses item.id as note id when note_card omits it', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, {
      data: { items: [{ id: 'fallback-1', note_card: { title: '无 id 卡片' } }] },
    });
    expect(collector.getLatest()?.noteId).toBe('fallback-1');
  });

  it('parses data.note_card and data.note.note_card shapes', () => {
    const flat = makeCollector();
    flat.ingestResponse(FEED_URL, {
      data: { note_card: { note_id: 'flat-1', title: '平铺', image_list: [{ url_default: 'https://i/x.jpg' }] } },
    });
    expect(flat.getLatest()?.noteId).toBe('flat-1');

    const nested = makeCollector();
    nested.ingestResponse(FEED_URL, {
      data: { note: { note_card: { note_id: 'nested-1', title: '嵌套' } } },
    });
    expect(nested.getLatest()?.noteId).toBe('nested-1');
  });

  it('reads camelCase fields and info_list image urls', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, {
      data: {
        items: [
          {
            id: 'camel-1',
            note_card: {
              noteId: 'camel-1',
              title: '驼峰字段',
              tagList: [{ name: '话题' }],
              user: { userId: 'u-2', nickName: '作者' },
              interactInfo: { likedCount: '2万', collectedCount: '10' },
              imageList: [
                {
                  infoList: [
                    { imageScene: 'WB_PRV', url: 'https://i/preview.jpg' },
                    { imageScene: 'WB_DFT', url: 'https://i/default.jpg' },
                  ],
                },
              ],
            },
          },
        ],
      },
    });
    const note = collector.getLatest();
    expect(note?.tags).toEqual(['话题']);
    expect(note?.author).toEqual({ id: 'u-2', name: '作者' });
    expect(note?.stats).toEqual({ likes: 20000, collects: 10 });
    expect(note?.images[0]?.url).toBe('https://i/default.jpg');
  });

  it('merges repeated responses for the same note without dropping existing values', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, {
      data: {
        note_card: {
          note_id: 'merge-1',
          title: '原标题',
          desc: '原正文',
          interact_info: { liked_count: 100 },
          image_list: [{ url_default: 'https://i/first.jpg', width: 1080, height: 1440 }],
        },
      },
    });
    collector.ingestResponse(FEED_URL, {
      data: {
        note_card: {
          note_id: 'merge-1',
          title: '新标题',
          interact_info: { collected_count: 20 },
          image_list: [
            { url_default: 'https://i/first.jpg' },
            { url_default: 'https://i/second.jpg', width: 720, height: 960 },
          ],
        },
      },
    });

    const note = collector.getLatest();
    expect(note?.title).toBe('原标题');
    expect(note?.desc).toBe('原正文');
    expect(note?.stats).toEqual({ likes: 100, collects: 20 });
    expect(note?.images.map((image) => image.url)).toEqual([
      'https://i/first.jpg',
      'https://i/second.jpg',
    ]);
    expect(note?.images[0]?.width).toBe(1080);
  });

  it('ignores responses with unknown shapes', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, { data: { unrelated: { foo: 'bar' } } });
    collector.ingestResponse(FEED_URL, { data: { items: [{ id: 'x' }] } });
    collector.ingestResponse(FEED_URL, { foo: 'bar' });
    expect(collector.getLatest()).toBeNull();
  });

  it('ignores unrelated response urls', () => {
    const collector = makeCollector();
    collector.ingestResponse(
      'https://edith.xiaohongshu.com/api/sns/web/v2/comment/page',
      { data: { note_card: { note_id: 'n', title: '标题' } } },
    );
    expect(collector.getLatest()).toBeNull();
  });

  it('safely ignores empty, malformed and non-object bodies', () => {
    const collector = makeCollector();
    expect(() => {
      collector.ingestResponse(FEED_URL, null);
      collector.ingestResponse(FEED_URL, undefined);
      collector.ingestResponse(FEED_URL, 'not json');
      collector.ingestResponse(FEED_URL, '{broken');
      collector.ingestResponse(FEED_URL, 42);
      collector.ingestResponse(FEED_URL, []);
    }).not.toThrow();
    expect(collector.getLatest()).toBeNull();
  });

  it('accepts a JSON string body', () => {
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, JSON.stringify({ data: { note_card: { note_id: 'str-1', title: '字符串' } } }));
    expect(collector.getLatest()?.noteId).toBe('str-1');
  });
});

describe('NoteCollector.readSsrState', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns null when there is no window', () => {
    expect(makeCollector().readSsrState()).toBeNull();
  });

  it('extracts a note from __INITIAL_STATE__ defensively', () => {
    const state = {
      note: {
        noteDetailMap: {
          'ssr-1': {
            note: {
              noteId: 'ssr-1',
              title: 'SSR 标题',
              desc: 'SSR 正文',
              imageList: [{ urlDefault: 'https://i/ssr.jpg', width: 1080, height: 1440 }],
              tagList: [{ name: '话题' }],
              user: { userId: 'u-3', nickname: 'SSR 作者' },
              interactInfo: { likedCount: '2万' },
            },
          },
        },
      },
    };
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/ssr-1' },
      devicePixelRatio: 1,
      __INITIAL_STATE__: state,
    });

    const note = makeCollector().readSsrState();
    expect(note?.noteId).toBe('ssr-1');
    expect(note?.title).toBe('SSR 标题');
    expect(note?.desc).toBe('SSR 正文');
    expect(note?.tags).toEqual(['话题']);
    expect(note?.author).toEqual({ id: 'u-3', name: 'SSR 作者' });
    expect(note?.stats).toEqual({ likes: 20000 });
    expect(note?.images[0]?.url).toBe('https://i/ssr.jpg');
    expect(note?.url).toBe('https://www.xiaohongshu.com/explore/ssr-1');
  });

  it('returns null when the SSR state has no note', () => {
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/none' },
      devicePixelRatio: 1,
      __INITIAL_STATE__: { user: { loggedIn: false } },
    });
    expect(makeCollector().readSsrState()).toBeNull();
  });

  it('prefers the note matching the current page url', () => {
    const state = {
      note: {
        noteDetailMap: {
          other: { note: { noteId: 'other', title: '其他笔记' } },
          target: { note: { noteId: 'target', title: '目标笔记' } },
        },
      },
    };
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/target' },
      devicePixelRatio: 1,
      __INITIAL_STATE__: state,
    });
    expect(makeCollector().readSsrState()?.noteId).toBe('target');
  });
});

describe('NoteCollector.ingestSsrState', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores a SSR snapshot forwarded from the MAIN world', () => {
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/ssr-2' },
      devicePixelRatio: 1,
    });

    const collector = makeCollector();
    collector.ingestSsrState({
      note: {
        noteDetailMap: {
          'ssr-2': {
            note: {
              noteId: 'ssr-2',
              title: 'SSR 转发标题',
              imageList: [{ urlDefault: 'https://i/ssr-2.jpg' }],
            },
          },
        },
      },
    });

    expect(collector.getLatest()?.noteId).toBe('ssr-2');
    expect(collector.getLatest()?.title).toBe('SSR 转发标题');
  });

  it('keeps response fields authoritative even if the page snapshot arrived first', () => {
    const collector = makeCollector();
    collector.ingestSsrState({ noteId: 'abc', title: '旧标题', desc: '正文',
      imageList: [{ urlDefault: 'https://i/old.jpg' }], interactInfo: { likedCount: 2 } });
    collector.ingestResponse(FEED_URL, { data: { note_card: {
      note_id: 'abc', title: '新标题', image_list: [{ url_default: 'https://i/new.jpg' }],
      interact_info: { liked_count: 10 },
    } } });
    expect(collector.getLatest()).toMatchObject({
      title: '新标题', desc: '正文', images: [{ url: 'https://i/new.jpg' }], stats: { likes: 10 },
    });
  });

  it('never uses a different note when the page changes', () => {
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/current' },
      __INITIAL_STATE__: { noteId: 'previous', title: '上一条笔记' },
    });
    expect(makeCollector().getLatest()).toBeNull();
  });

  it('ignores malformed SSR snapshots', () => {
    const collector = makeCollector();
    collector.ingestSsrState(null);
    collector.ingestSsrState({});
    collector.ingestSsrState('not-json');
    expect(collector.getLatest()).toBeNull();
  });
});

describe('NoteCollector page scoping', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores feed cards for other notes when the page note id is known', () => {
    vi.stubGlobal('window', {
      location: { href: 'https://www.xiaohongshu.com/explore/wanted' },
      devicePixelRatio: 1,
    });
    const collector = makeCollector();
    collector.ingestResponse(FEED_URL, {
      data: { items: [{ id: 'recommended', note_card: { note_id: 'recommended', title: '推荐' } }] },
    });
    expect(collector.getLatest()).toBeNull();

    collector.ingestResponse(FEED_URL, {
      data: { items: [{ id: 'wanted', note_card: { note_id: 'wanted', title: '目标' } }] },
    });
    expect(collector.getLatest()?.noteId).toBe('wanted');
  });
});

describe('NoteCollector.readDom', () => {
  it('returns null when there is no document', () => {
    expect(makeCollector().readDom()).toBeNull();
  });
});
