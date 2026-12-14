// WXT 0.21 的 entrypoint finder 不识别 content-main.ts，因此该文件按 unlisted script 构建，
// 再由 wxt.config.ts 的 manifest 显式注册为 MAIN world、document_start 的内容脚本。
import { defineContentScript } from 'wxt/utils/define-content-script';
import { MESSAGE_SOURCE } from '../shared/constants';
import type { MainWorldResponseEvent, MainWorldSsrEvent } from '../shared/messages';
import { isNoteResponseUrl } from '../adapters/xiaohongshu';

interface HookedWindow extends Window {
  __inspireDecodeMainHooked__?: boolean;
  __INITIAL_STATE__?: unknown;
  __INITIAL_SSR_STATE__?: unknown;
}

/** 把响应体转发给 ISOLATED world；失败不影响页面本身。 */
function emitResponse(url: string, body: unknown): void {
  const event: MainWorldResponseEvent = {
    source: MESSAGE_SOURCE,
    type: 'network-response',
    payload: { url, body, at: Date.now() },
  };
  try {
    window.postMessage(event, window.location.origin);
  } catch (error) {
    console.warn('[InspireDecode] postMessage failed', error);
  }
}

async function readFetchResponse(url: string, response: Response): Promise<void> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType && !contentType.includes('json')) return;
  try {
    // clone 保证不消费页面自己的响应体。
    emitResponse(url, await response.clone().json());
  } catch {
    // 解析失败静默忽略：可能不是 JSON，或页面已取消请求。
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
  if (typeof Request !== 'undefined' && input instanceof Request) return input.url;
  return '';
}

function installFetchHook(): void {
  const originalFetch = window.fetch;
  if (typeof originalFetch !== 'function') return;

  const patchedFetch: typeof window.fetch = function patchedFetch(
    this: Window,
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const result = originalFetch.call(this, input, init);
    const url = requestUrl(input);
    if (url && isNoteResponseUrl(url)) {
      // 在页面注册自己的 then 之前挂上 clone，避免响应体被消费。
      void result.then((response) => readFetchResponse(url, response)).catch(() => {
        // 请求失败由页面自己处理，这里不改变语义。
      });
    }
    return result;
  } as typeof window.fetch;

  window.fetch = patchedFetch;
}

function captureXhrBody(xhr: XMLHttpRequest, fallbackUrl: string): void {
  const url = xhr.responseURL || fallbackUrl;
  try {
    if (xhr.responseType === '' || xhr.responseType === 'text') {
      const text = xhr.responseText;
      if (!text) return;
      emitResponse(url, JSON.parse(text) as unknown);
      return;
    }
    if (xhr.responseType === 'json') {
      const body: unknown = xhr.response;
      if (body !== null && typeof body === 'object') emitResponse(url, body);
    }
  } catch {
    // 解析失败静默忽略，不影响页面原有响应。
  }
}

type XhrOpen = (
  method: string,
  url: string | URL,
  async?: boolean,
  user?: string | null,
  password?: string | null,
) => void;
type XhrSend = (body?: Document | XMLHttpRequestBodyInit | null) => void;

function installXhrHook(): void {
  const proto = XMLHttpRequest.prototype;
  const urls = new WeakMap<XMLHttpRequest, string>();
  const originalOpen = proto.open as unknown as XhrOpen;
  const originalSend = proto.send as unknown as XhrSend;

  proto.open = function patchedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    user?: string | null,
    password?: string | null,
  ): void {
    urls.set(this, typeof url === 'string' ? url : url.href);
    originalOpen.call(this, method, url, async ?? true, user, password);
  } as unknown as typeof proto.open;

  proto.send = function patchedSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const url = urls.get(this) ?? '';
    if (url && isNoteResponseUrl(url)) {
      this.addEventListener('loadend', () => captureXhrBody(this, url), { once: true });
    }
    originalSend.call(this, body);
  } as unknown as typeof proto.send;
}

/** ISOLATED world 读不到页面的 JS 全局，SSR 状态需要从 MAIN world 转发一次。 */
function emitSsrState(): void {
  const pageWindow = window as HookedWindow;
  const state = pageWindow.__INITIAL_STATE__ ?? pageWindow.__INITIAL_SSR_STATE__;
  if (typeof state !== 'object' || state === null) return;

  const event: MainWorldSsrEvent = {
    source: MESSAGE_SOURCE,
    type: 'ssr-state',
    payload: { state, at: Date.now() },
  };
  try {
    window.postMessage(event, window.location.origin);
  } catch (error) {
    console.warn('[InspireDecode] SSR postMessage failed', error);
  }
}

export default defineContentScript({
  matches: ['https://www.xiaohongshu.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const hookedWindow = window as HookedWindow;
    if (hookedWindow.__inspireDecodeMainHooked__) return;
    hookedWindow.__inspireDecodeMainHooked__ = true;

    installFetchHook();
    installXhrHook();

    // 页面已可见时，延迟脚本可能仍在阻塞 DOMContentLoaded。内联状态就绪后立即转发。
    function relayWhenParsed() {
      if (hookedWindow.__INITIAL_STATE__ ?? hookedWindow.__INITIAL_SSR_STATE__) {
        emitSsrState();
      } else if (document.readyState !== 'complete') {
        document.addEventListener('DOMContentLoaded', emitSsrState, { once: true });
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('readystatechange', relayWhenParsed, { once: true });
    } else {
      relayWhenParsed();
    }
  },
});
