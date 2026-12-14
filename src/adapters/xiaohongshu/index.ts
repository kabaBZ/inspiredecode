import type { ImageRect, NoteAuthor, NoteImage, NoteSample, NoteStats } from '../../shared/domain';

type Dict = Record<string, unknown>;

const PLATFORM = 'xiaohongshu' as const;
const NOTE_HOST = 'www.xiaohongshu.com';
const PAGE_PATH_PATTERN = /^\/(?:explore|discovery\/item)\/[^/?#]+/;
const NOTE_URL_PATTERN = /^\/(?:explore|discovery\/item)\/([^/?#]+)/;
/** 小红书笔记详情相关接口：/api/sns/web/.../feed、/api/sns/web/.../note/... */
const NOTE_API_PATTERN = /\/api\/sns\/web\/(?:[^/]+\/)*(?:note|feed)(?:\/|$)/;

function isDict(value: unknown): value is Dict {
  return typeof value === 'object' && value !== null;
}

/** 取第一个非空值；跳过 undefined / null / 空字符串，避免蛇形字段为空时挡住驼峰字段。 */
function pick(obj: Dict, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseCount(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : undefined;
  }
  if (typeof value !== 'string') return undefined;
  const text = value.trim().replace(/,/g, '');
  const match = /^(\d+(?:\.\d+)?)\s*(万|亿|w|k|m)?\+?$/i.exec(text);
  if (!match) return undefined;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return undefined;
  switch (match[2]?.toLowerCase()) {
    case '万':
    case 'w':
      return Math.round(base * 10000);
    case '亿':
      return Math.round(base * 100000000);
    case 'k':
      return Math.round(base * 1000);
    case 'm':
      return Math.round(base * 1000000);
    default:
      return Math.round(base);
  }
}

function asDimension(value: unknown): number | undefined {
  const parsed = parseCount(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const tags: string[] = [];
  for (const item of raw) {
    const name =
      typeof item === 'string' ? item : isDict(item) ? asString(pick(item, 'name')) : '';
    const tag = name.trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

function normalizeComments(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const comments: string[] = [];
  for (const item of raw) {
    let content = '';
    if (typeof item === 'string') {
      content = item.trim();
    } else if (isDict(item)) {
      content = asString(pick(item, 'content', 'text'));
    }
    if (content && !comments.includes(content)) comments.push(content);
  }
  return comments;
}

function normalizeAuthor(raw: unknown): NoteAuthor {
  if (!isDict(raw)) return { name: '' };
  const id = asString(pick(raw, 'user_id', 'userId', 'id'));
  const name = asString(pick(raw, 'nickname', 'nickName', 'nick_name', 'name'));
  return id ? { id, name } : { name };
}

function normalizeStats(raw: unknown): NoteStats {
  if (!isDict(raw)) return {};
  const stats: NoteStats = {};
  const likes = parseCount(pick(raw, 'liked_count', 'likedCount'));
  const collects = parseCount(pick(raw, 'collected_count', 'collectedCount'));
  const comments = parseCount(pick(raw, 'comment_count', 'commentCount'));
  const shares = parseCount(pick(raw, 'share_count', 'shareCount'));
  if (likes !== undefined) stats.likes = likes;
  if (collects !== undefined) stats.collects = collects;
  if (comments !== undefined) stats.comments = comments;
  if (shares !== undefined) stats.shares = shares;
  return stats;
}

function pickImageUrl(image: Dict): string | undefined {
  const direct = asString(pick(image, 'url_default', 'urlDefault', 'url_pre', 'urlPre', 'url'));
  if (direct) return direct;
  const infoList = pick(image, 'info_list', 'infoList');
  if (!Array.isArray(infoList)) return undefined;
  const entries = infoList.filter(isDict);
  const preferred = entries.find(
    (entry) => asString(pick(entry, 'image_scene', 'imageScene')).toUpperCase() === 'WB_DFT',
  );
  const chosen = preferred ?? entries[0];
  return chosen ? asString(pick(chosen, 'url')) || undefined : undefined;
}

function pickDimensions(image: Dict): { width?: number; height?: number } {
  const width = asDimension(pick(image, 'width'));
  const height = asDimension(pick(image, 'height'));
  if (width !== undefined && height !== undefined) return { width, height };
  const infoList = pick(image, 'info_list', 'infoList');
  if (!Array.isArray(infoList)) return { width, height };
  let fallbackWidth = width;
  let fallbackHeight = height;
  for (const entry of infoList) {
    if (!isDict(entry)) continue;
    fallbackWidth ??= asDimension(pick(entry, 'width'));
    fallbackHeight ??= asDimension(pick(entry, 'height'));
  }
  return { width: fallbackWidth, height: fallbackHeight };
}

function compactImage(image: NoteImage): NoteImage {
  const result: NoteImage = { index: image.index };
  if (image.url !== undefined) result.url = image.url;
  if (image.width !== undefined) result.width = image.width;
  if (image.height !== undefined) result.height = image.height;
  if (image.rect !== undefined) result.rect = image.rect;
  return result;
}

/** 笔记图片顺序从 1 开始，与导出文件名 01.jpg… 对齐。 */
function normalizeImages(raw: unknown): NoteImage[] {
  if (!Array.isArray(raw)) return [];
  const images: NoteImage[] = [];
  raw.forEach((item, position) => {
    if (typeof item === 'string') {
      const url = item.trim();
      images.push(url ? { index: position + 1, url } : { index: position + 1 });
      return;
    }
    if (!isDict(item)) return;
    const url = pickImageUrl(item);
    const { width, height } = pickDimensions(item);
    const image: NoteImage = { index: position + 1 };
    if (url) image.url = url;
    if (width !== undefined) image.width = width;
    if (height !== undefined) image.height = height;
    images.push(image);
  });
  return images;
}

function pickNoteId(card: Dict, fallbackId?: string): string {
  const direct = asString(pick(card, 'note_id', 'noteId'));
  if (direct) return direct;
  return fallbackId ? fallbackId.trim() : '';
}

function looksLikeNote(value: Dict, fallbackId?: string): boolean {
  const id = (fallbackId?.trim() ?? '') || asString(pick(value, 'note_id', 'noteId', 'id'));
  if (!id) return false;
  const hasImages = Array.isArray(pick(value, 'image_list', 'imageList'));
  const hasText = asString(pick(value, 'title')) !== '' || asString(pick(value, 'desc', 'description')) !== '';
  const hasUser = isDict(pick(value, 'user', 'author'));
  return hasImages || hasText || hasUser;
}

interface RawCard {
  card: Dict;
  fallbackId?: string;
}

/** 兼容 data.note_card / data.note.note_card / data.items[].note_card / data.note 等响应形状。 */
function collectNoteCards(body: unknown): RawCard[] {
  const cards: RawCard[] = [];
  const seen = new Set<Dict>();
  const add = (candidate: unknown, fallbackId?: string): void => {
    if (!isDict(candidate) || seen.has(candidate) || !looksLikeNote(candidate, fallbackId)) return;
    seen.add(candidate);
    cards.push(fallbackId ? { card: candidate, fallbackId } : { card: candidate });
  };

  const containers: Dict[] = [];
  if (isDict(body)) {
    containers.push(body);
    if (isDict(body['data'])) containers.push(body['data']);
  }
  for (const container of containers) {
    add(pick(container, 'note_card', 'noteCard'));
    const note = pick(container, 'note');
    if (isDict(note)) {
      add(pick(note, 'note_card', 'noteCard'));
      add(note);
    }
    const items = pick(container, 'items');
    if (Array.isArray(items)) {
      for (const item of items) {
        if (!isDict(item)) continue;
        const fallbackId = asString(pick(item, 'id', 'note_id', 'noteId'));
        const card = pick(item, 'note_card', 'noteCard');
        if (isDict(card)) add(card, fallbackId);
        else add(item, fallbackId);
      }
    }
  }
  return cards;
}

function currentPageUrl(): string {
  if (typeof window === 'undefined') return '';
  const href = window.location?.href;
  return typeof href === 'string' && isSupportedPage(href) ? href : '';
}

function pageNoteId(url: string): string {
  try {
    const parsed = new URL(url);
    const match = NOTE_URL_PATTERN.exec(parsed.pathname);
    if (match?.[1]) return decodeURIComponent(match[1]);
    return parsed.searchParams.get('noteId') ?? parsed.searchParams.get('note_id') ?? '';
  } catch {
    return '';
  }
}

function expectedNoteId(): string {
  const pageUrl = currentPageUrl();
  return pageUrl ? pageNoteId(pageUrl) : '';
}

function canonicalNoteUrl(noteId: string): string {
  return `https://${NOTE_HOST}/explore/${encodeURIComponent(noteId)}`;
}

function resolveSampleUrl(noteId: string): string {
  const pageUrl = currentPageUrl();
  if (pageUrl && pageNoteId(pageUrl) === noteId) return pageUrl;
  return canonicalNoteUrl(noteId);
}

function buildSampleFromCard(card: Dict, fallbackId?: string): NoteSample | null {
  const noteId = pickNoteId(card, fallbackId);
  if (!noteId) return null;
  return {
    platform: PLATFORM,
    url: resolveSampleUrl(noteId),
    noteId,
    title: asString(pick(card, 'title')),
    desc: asString(pick(card, 'desc', 'description')),
    tags: normalizeTags(pick(card, 'tag_list', 'tagList')),
    author: normalizeAuthor(pick(card, 'user', 'author')),
    stats: normalizeStats(pick(card, 'interact_info', 'interactInfo')),
    comments: normalizeComments(pick(card, 'comments', 'comment_list', 'commentList')),
    images: normalizeImages(pick(card, 'image_list', 'imageList')),
    capturedAt: new Date().toISOString(),
  };
}

function hasMeaningfulContent(sample: NoteSample): boolean {
  return sample.title !== '' || sample.desc !== '' || sample.images.length > 0;
}

function preferNonEmpty(existing: string, incoming: string): string {
  return existing.trim() !== '' ? existing : incoming;
}

function mergeStrings(existing: string[], incoming: string[]): string[] {
  const merged = [...existing];
  for (const value of incoming) {
    if (!merged.includes(value)) merged.push(value);
  }
  return merged;
}

function mergeAuthor(existing: NoteAuthor, incoming: NoteAuthor): NoteAuthor {
  const merged: NoteAuthor = { name: preferNonEmpty(existing.name, incoming.name) };
  const id = existing.id ?? incoming.id;
  if (id !== undefined) merged.id = id;
  return merged;
}

function mergeStats(existing: NoteStats, incoming: NoteStats): NoteStats {
  const merged: NoteStats = {};
  if (existing.likes !== undefined || incoming.likes !== undefined) {
    merged.likes = existing.likes ?? incoming.likes;
  }
  if (existing.collects !== undefined || incoming.collects !== undefined) {
    merged.collects = existing.collects ?? incoming.collects;
  }
  if (existing.comments !== undefined || incoming.comments !== undefined) {
    merged.comments = existing.comments ?? incoming.comments;
  }
  if (existing.shares !== undefined || incoming.shares !== undefined) {
    merged.shares = existing.shares ?? incoming.shares;
  }
  return merged;
}

function mergeImages(existing: NoteImage[], incoming: NoteImage[]): NoteImage[] {
  const byIndex = new Map<number, NoteImage>();
  for (const image of [...existing, ...incoming]) {
    const previous = byIndex.get(image.index);
    if (!previous) {
      byIndex.set(image.index, compactImage(image));
      continue;
    }
    byIndex.set(
      image.index,
      compactImage({
        index: image.index,
        url: previous.url ?? image.url,
        width: previous.width ?? image.width,
        height: previous.height ?? image.height,
        rect: previous.rect ?? image.rect,
      }),
    );
  }
  return [...byIndex.values()].sort((a, b) => a.index - b.index);
}

/** 同一 noteId 的多次响应合并：保留已有非空值，数组取并集。 */
function mergeNoteSamples(existing: NoteSample, incoming: NoteSample): NoteSample {
  return {
    platform: PLATFORM,
    url: existing.url || incoming.url,
    noteId: existing.noteId || incoming.noteId,
    title: preferNonEmpty(existing.title, incoming.title),
    desc: preferNonEmpty(existing.desc, incoming.desc),
    tags: mergeStrings(existing.tags, incoming.tags),
    author: mergeAuthor(existing.author, incoming.author),
    stats: mergeStats(existing.stats, incoming.stats),
    comments: mergeStrings(existing.comments, incoming.comments),
    images: mergeImages(existing.images, incoming.images),
    capturedAt: incoming.capturedAt,
  };
}

function urlKey(raw: string): string {
  try {
    const parsed = new URL(raw, 'https://www.xiaohongshu.com');
    let path = parsed.pathname;
    const bang = path.indexOf('!');
    if (bang >= 0) path = path.slice(0, bang);
    return `${parsed.hostname}${path}`;
  } catch {
    return raw.split('?')[0] ?? raw;
  }
}

function basenameKey(raw: string): string {
  const key = urlKey(raw);
  const slash = key.lastIndexOf('/');
  return slash >= 0 ? key.slice(slash + 1) : key;
}

interface DomImage {
  element: HTMLImageElement;
  url: string;
}

function rectOf(element: Element): ImageRect | null {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, dpr };
}

const NOTE_ROOT_SELECTORS = [
  '#noteContainer',
  '.note-scroller',
  '.note-container',
  '.note-detail',
  '.note-detail-mask',
];
const CAROUSEL_IMAGE_SELECTOR = '.swiper-slide img, .note-slider img, .slider-container img';
/** 轮播选择器失配时退回容器内大图，避免把头像、图标当成笔记图片。 */
const MIN_FALLBACK_IMAGE_SIZE = 120;

function queryElements(selectors: string[]): Element[] {
  if (typeof document === 'undefined') return [];
  const seen = new Set<Element>();
  const elements: Element[] = [];
  for (const selector of selectors) {
    for (const element of Array.from(document.querySelectorAll(selector))) {
      if (!seen.has(element)) {
        seen.add(element);
        elements.push(element);
      }
    }
  }
  return elements;
}

function collectDomImages(): DomImage[] {
  if (typeof document === 'undefined') return [];
  let candidates = Array.from(document.querySelectorAll<HTMLImageElement>(CAROUSEL_IMAGE_SELECTOR));
  if (candidates.length === 0) {
    const roots = queryElements(NOTE_ROOT_SELECTORS);
    const scope: ParentNode = roots[0] ?? document;
    candidates = Array.from(scope.querySelectorAll('img')).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width >= MIN_FALLBACK_IMAGE_SIZE && rect.height >= MIN_FALLBACK_IMAGE_SIZE;
    });
  }
  const seen = new Set<string>();
  const images: DomImage[] = [];
  for (const element of candidates) {
    const url = element.currentSrc || element.src;
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) continue;
    if (rectOf(element) === null) continue;
    const key = urlKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    images.push({ element, url });
  }
  return images;
}

/** 把能匹配到的 DOM 图片补上视口 rect，供模块 B 截屏兜底。 */
function attachDomRects(sample: NoteSample): NoteSample {
  if (typeof document === 'undefined') return sample;
  const domImages = collectDomImages();
  if (domImages.length === 0) return sample;
  const byKey = new Map<string, DomImage>();
  const byBasename = new Map<string, DomImage>();
  for (const domImage of domImages) {
    byKey.set(urlKey(domImage.url), domImage);
    byBasename.set(basenameKey(domImage.url), domImage);
  }
  const images = sample.images.map((image) => {
    if (!image.url) return image;
    const match = byKey.get(urlKey(image.url)) ?? byBasename.get(basenameKey(image.url));
    if (!match) return image;
    const rect = rectOf(match.element);
    return rect ? compactImage({ ...image, rect }) : image;
  });
  return { ...sample, images };
}

function firstText(selectors: string[]): string {
  if (typeof document === 'undefined') return '';
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    const text = element?.textContent?.trim();
    if (text) return text;
  }
  return '';
}

function readDomTags(): string[] {
  const scopes = queryElements(['#detail-desc', '.note-content', '.note-scroller', '.note-container']);
  const tags: string[] = [];
  for (const scope of scopes) {
    for (const element of Array.from(scope.querySelectorAll('.tag'))) {
      const text = element.textContent?.trim() ?? '';
      if (text && !tags.includes(text)) tags.push(text);
    }
  }
  return tags;
}

function readDomAuthor(): NoteAuthor {
  const name = firstText([
    '.author-wrapper .username',
    '.author-container .username',
    '.author-wrapper .name',
    '.note-author .name',
    '.user-name',
  ]);
  if (typeof document === 'undefined') return { name };
  const link = document.querySelector<HTMLAnchorElement>('a[href*="/user/profile/"]');
  const href = link?.getAttribute('href') ?? '';
  const match = /\/user\/profile\/([^/?#]+)/.exec(href);
  if (!match?.[1]) return { name };
  return { id: decodeURIComponent(match[1]), name };
}

function readDomImages(): NoteImage[] {
  return collectDomImages().map((domImage, position) => {
    const { element } = domImage;
    const rect = rectOf(element);
    const image: NoteImage = { index: position + 1, url: domImage.url };
    const width = element.naturalWidth > 0 ? element.naturalWidth : Math.round(rect?.width ?? 0);
    const height = element.naturalHeight > 0 ? element.naturalHeight : Math.round(rect?.height ?? 0);
    if (width > 0) image.width = width;
    if (height > 0) image.height = height;
    if (rect) image.rect = rect;
    return image;
  });
}

function readDom(): NoteSample | null {
  if (typeof document === 'undefined') return null;
  const noteId = expectedNoteId();
  if (!noteId) return null;

  const title = firstText([
    '#detail-title',
    '.note-content .title',
    '.note-scroller .title',
    '.note-container .title',
    '.note-detail .title',
  ]);
  const desc = firstText([
    '#detail-desc',
    '.note-content .desc',
    '.note-scroller .desc',
    '.note-container .desc',
    '.note-detail .desc',
  ]);
  const images = readDomImages();
  if (!title && !desc && images.length === 0) return null;

  return {
    platform: PLATFORM,
    url: resolveSampleUrl(noteId),
    noteId,
    title,
    desc,
    tags: readDomTags(),
    author: readDomAuthor(),
    stats: {},
    comments: [],
    images,
    capturedAt: new Date().toISOString(),
  };
}

/** 从 SSR 状态里找出像笔记的对象；优先匹配当前页面 noteId。 */
function findSsrNotes(state: unknown): Array<{ card: Dict; id: string }> {
  const found: Array<{ card: Dict; id: string }> = [];
  const seen = new Set<unknown>();
  let visited = 0;
  const visit = (value: unknown, depth: number): void => {
    if (depth > 8 || visited > 4000 || !isDict(value) || seen.has(value)) return;
    visited += 1;
    seen.add(value);
    const id = asString(pick(value, 'note_id', 'noteId'));
    if (id) {
      const hasImages = Array.isArray(pick(value, 'image_list', 'imageList'));
      const hasContent =
        asString(pick(value, 'title')) !== '' || asString(pick(value, 'desc', 'description')) !== '';
      if (hasImages || hasContent) found.push({ card: value, id });
    }
    for (const key of Object.keys(value)) visit(value[key], depth + 1);
  };
  visit(state, 0);
  return found;
}

function sampleFromSsrState(state: unknown): NoteSample | null {
  if (!isDict(state)) return null;

  const candidates = findSsrNotes(state);
  if (candidates.length === 0) return null;
  const expected = expectedNoteId();
  const chosen = expected ? candidates.find(candidate => candidate.id === expected) : candidates[0];
  if (!chosen) return null;

  const sample = buildSampleFromCard(chosen.card, chosen.id);
  if (!sample || !hasMeaningfulContent(sample)) return null;
  return attachDomRects(sample);
}

function readSsrState(): NoteSample | null {
  if (typeof window === 'undefined') return null;
  const globalState = window as unknown as Dict;
  return sampleFromSsrState(globalState['__INITIAL_STATE__'] ?? globalState['__INITIAL_SSR_STATE__']);
}

/**
 * 判断一个响应 URL 是否属于小红书笔记详情接口。
 * 只做被动筛选，绝不会主动发起请求。
 */
export function isNoteResponseUrl(rawUrl: string, base?: string): boolean {
  try {
    const baseUrl =
      base ?? (typeof window !== 'undefined' ? window.location.href : `https://${NOTE_HOST}/`);
    return NOTE_API_PATTERN.test(new URL(rawUrl, baseUrl).pathname);
  } catch {
    return false;
  }
}

export function isSupportedPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === NOTE_HOST &&
      PAGE_PATH_PATTERN.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export interface NoteCollector {
  ingestResponse(url: string, body: unknown): void;
  ingestSsrState(state: unknown): void;
  readSsrState(): NoteSample | null;
  readDom(): NoteSample | null;
  getLatest(): NoteSample | null;
}

export function createNoteCollector(): NoteCollector {
  const samples = new Map<string, NoteSample>();
  // 页面快照只补全接口缺失的字段，不能因它先到就覆盖接口数据。
  let snapshot: NoteSample | null = null;
  let lastIngestedId = '';

  function storeSample(sample: NoteSample): void {
    const previous = samples.get(sample.noteId);
    samples.set(sample.noteId, previous ? mergeNoteSamples(previous, sample) : sample);
    lastIngestedId = sample.noteId;
  }

  function ingestResponse(url: string, body: unknown): void {
    if (!isNoteResponseUrl(url)) return;
    let payload: unknown = body;
    if (typeof body === 'string') {
      try {
        payload = JSON.parse(body) as unknown;
      } catch {
        return;
      }
    }
    const expected = expectedNoteId();
    for (const { card, fallbackId } of collectNoteCards(payload)) {
      const noteId = pickNoteId(card, fallbackId);
      if (!noteId) continue;
      if (expected && noteId !== expected) continue;
      const sample = buildSampleFromCard(card, fallbackId);
      if (!sample) continue;
      storeSample(sample);
    }
  }

  function ingestSsrState(state: unknown): void {
    const sample = sampleFromSsrState(state);
    if (sample) snapshot = sample;
  }

  function getLatest(): NoteSample | null {
    const noteId = expectedNoteId() || lastIngestedId || snapshot?.noteId;
    const response = noteId ? samples.get(noteId) : undefined;
    const ssr = snapshot && snapshot.noteId === noteId ? snapshot : readSsrState();
    const sample = response && ssr && response.noteId === ssr.noteId
      ? mergeNoteSamples(response, ssr)
      : response ?? ssr;
    if (!sample || !hasMeaningfulContent(sample)) return readDom();
    if (!sample.images.length) {
      const dom = readDom();
      if (dom?.noteId === sample.noteId) return mergeNoteSamples(sample, dom);
    }
    return attachDomRects(sample);
  }

  return { ingestResponse, ingestSsrState, readSsrState, readDom, getLatest };
}
