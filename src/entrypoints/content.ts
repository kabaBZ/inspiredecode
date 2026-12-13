import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { AppError, toAppErrorShape } from '../shared/errors';
import { MESSAGE_SOURCE } from '../shared/constants';
import type {
  ContentMessage,
  ContentResponse,
  MainWorldResponseEvent,
  MainWorldSsrEvent,
  RuntimeMessage,
} from '../shared/messages';
import { createNoteCollector, isSupportedPage } from '../adapters/xiaohongshu';

type Dict = Record<string, unknown>;

const HOST_ID = 'inspiredecode-root';
const NOTE_CONTAINER_SELECTORS = [
  '#noteContainer .note-scroller',
  '#noteContainer',
  '.note-scroller',
  '.note-container',
  '.note-detail',
];

function isDict(value: unknown): value is Dict {
  return typeof value === 'object' && value !== null;
}

function isMainWorldResponse(data: unknown): data is MainWorldResponseEvent {
  if (!isDict(data)) return false;
  if (data['source'] !== MESSAGE_SOURCE || data['type'] !== 'network-response') return false;
  const payload = data['payload'];
  return isDict(payload) && typeof payload['url'] === 'string' && 'body' in payload;
}

function isMainWorldSsrEvent(data: unknown): data is MainWorldSsrEvent {
  if (!isDict(data)) return false;
  if (data['source'] !== MESSAGE_SOURCE || data['type'] !== 'ssr-state') return false;
  const payload = data['payload'];
  return isDict(payload) && 'state' in payload;
}

function isContentMessage(message: unknown): message is ContentMessage {
  return isDict(message) && message['type'] === 'capture:note';
}

function isOkResponse(response: unknown): boolean {
  return isDict(response) && response['ok'] === true;
}

function handleCapture(collector: ReturnType<typeof createNoteCollector>): ContentResponse {
  try {
    if (!isSupportedPage(location.href)) {
      throw new AppError('NOT_SUPPORTED_PAGE', '当前页面不是小红书笔记页');
    }
    const note = collector.getLatest() ?? collector.readSsrState() ?? collector.readDom();
    if (!note) {
      throw new AppError('CAPTURE_FAILED', '未读取到笔记数据，请刷新页面后重试');
    }
    return { ok: true, data: note };
  } catch (error) {
    return { ok: false, error: toAppErrorShape(error) };
  }
}

function findNoteContainer(): Element | null {
  for (const selector of NOTE_CONTAINER_SELECTORS) {
    const element = document.querySelector(selector);
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width >= 80 && rect.height >= 80) return element;
  }
  return null;
}

interface Launcher {
  update(): void;
}

function mountLauncher(): Launcher | null {
  if (document.getElementById(HOST_ID)) return null;
  const root = document.documentElement;
  if (!root) return null;

  const host = document.createElement('div');
  host.id = HOST_ID;
  // 宿主上不留下可被页面样式命中的布局，内部再用 Shadow DOM 隔离。
  host.setAttribute('style', 'all: initial;');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .wrap {
        position: fixed;
        right: 20px;
        bottom: 88px;
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
      }
      .wrap[hidden] { display: none; }
      .hint {
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(20, 20, 24, 0.78);
        color: #fff;
        font-size: 12px;
        line-height: 1.6;
        white-space: nowrap;
        pointer-events: none;
      }
      .hint[hidden] { display: none; }
      .launcher {
        pointer-events: auto;
        border: 0;
        cursor: pointer;
        padding: 9px 18px;
        border-radius: 999px;
        background: linear-gradient(135deg, #ff2e4d, #ff5b6e);
        color: #fff;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: 0.02em;
        box-shadow: 0 6px 20px rgba(255, 46, 77, 0.35);
        transition: transform 120ms ease, box-shadow 120ms ease;
      }
      .launcher:hover {
        transform: translateY(-1px);
        box-shadow: 0 8px 24px rgba(255, 46, 77, 0.45);
      }
      .outline {
        position: fixed;
        display: none;
        box-sizing: border-box;
        border: 2px dashed rgba(255, 46, 77, 0.85);
        border-radius: 12px;
        pointer-events: none;
        z-index: 2147483646;
        transition: left 80ms ease, top 80ms ease, width 80ms ease, height 80ms ease;
      }
      .toast {
        position: fixed;
        right: 20px;
        bottom: 140px;
        z-index: 2147483647;
        display: block;
        max-width: 260px;
        padding: 8px 12px;
        border-radius: 8px;
        background: rgba(20, 20, 24, 0.92);
        color: #fff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
        font-size: 12px;
        line-height: 1.5;
        pointer-events: none;
      }
      .toast[hidden] { display: none; }
    </style>
    <div class="wrap" hidden>
      <div class="hint">打开笔记后点击解码</div>
      <button class="launcher" type="button" title="解码当前笔记">✦ 解码</button>
    </div>
    <div class="outline" hidden></div>
    <div class="toast" hidden></div>
  `;

  const wrap = shadow.querySelector<HTMLElement>('.wrap');
  const hint = shadow.querySelector<HTMLElement>('.hint');
  const launcherButton = shadow.querySelector<HTMLButtonElement>('.launcher');
  const outline = shadow.querySelector<HTMLElement>('.outline');
  const toast = shadow.querySelector<HTMLElement>('.toast');
  if (!wrap || !hint || !launcherButton || !outline || !toast) return null;

  let toastTimer: number | undefined;
  const showToast = (text: string): void => {
    toast.textContent = text;
    toast.hidden = false;
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 3200);
  };

  const openPanel = async (): Promise<void> => {
    try {
      const message: RuntimeMessage = { type: 'panel:open' };
      const response: unknown = await browser.runtime.sendMessage(message);
      if (!isOkResponse(response)) throw new Error('panel:open was rejected');
    } catch (error) {
      console.warn('[InspireDecode] Failed to open side panel', error);
      showToast('请点击工具栏图标打开侧边栏');
    }
  };

  launcherButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void openPanel();
  });

  root.appendChild(host);
  const update = (): void => {
    const supported = isSupportedPage(location.href);
    wrap.hidden = !supported;
    if (!supported) {
      outline.style.display = 'none';
      toast.hidden = true;
      return;
    }
    const container = findNoteContainer();
    if (!container) {
      hint.hidden = false;
      outline.style.display = 'none';
      return;
    }
    hint.hidden = true;
    const rect = container.getBoundingClientRect();
    outline.hidden = false;
    outline.style.display = 'block';
    outline.style.left = `${Math.max(0, rect.left)}px`;
    outline.style.top = `${Math.max(0, rect.top)}px`;
    outline.style.width = `${rect.width}px`;
    outline.style.height = `${rect.height}px`;
  };

  return { update };
}

function watchLauncher(launcher: Launcher): void {
  let rafId = 0;
  const schedule = (): void => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      launcher.update();
    });
  };
  window.addEventListener('scroll', schedule, { passive: true, capture: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('popstate', schedule);
  // 内容脚本在 document_start 注入，笔记容器要等 DOM 解析后才出现。
  document.addEventListener('DOMContentLoaded', schedule, { once: true });
  window.addEventListener('load', schedule, { once: true });

  let currentHref = location.href;
  window.setInterval(() => {
    if (location.href !== currentHref) {
      currentHref = location.href;
      schedule();
    }
  }, 1000);

  launcher.update();
}

export default defineContentScript({
  matches: ['https://www.xiaohongshu.com/*'],
  runAt: 'document_start',
  main() {
    const collector = createNoteCollector();

    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      if (isMainWorldResponse(event.data)) {
        collector.ingestResponse(event.data.payload.url, event.data.payload.body);
        return;
      }
      if (isMainWorldSsrEvent(event.data)) {
        collector.ingestSsrState(event.data.payload.state);
      }
    });

    // Chrome 148 之前不接受监听器返回 Promise；用 sendResponse 保持兼容。
    browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      if (!isContentMessage(message)) return undefined;
      sendResponse(handleCapture(collector));
      return true;
    });

    const launcher = mountLauncher();
    if (launcher) watchLauncher(launcher);
  },
});
