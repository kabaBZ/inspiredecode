import { browser } from 'wxt/browser';
import { isSupportedPage } from '../adapters/xiaohongshu';
import { decodeCapture, renderMarkdown } from '../blueprint';
import { captureImages } from '../capture';
import { probeEndpoint } from '../llm';
import { AppError, toAppErrorShape } from '../shared';
import type {
  Blueprint,
  CaptureResult,
  ContentMessage,
  ContentResponse,
  ImageOptions,
  NoteSample,
  RuntimeMessage,
  RuntimeResponse,
  Settings,
} from '../shared';
import {
  addHistory,
  clearHistory,
  getHistory,
  getSettings,
  listHistory,
  saveSettings,
} from '../storage';

const RUNTIME_MESSAGE_TYPES: ReadonlySet<string> = new Set<string>([
  'capture:all',
  'decode:start',
  'endpoint:probe',
  'settings:get',
  'settings:save',
  'history:list',
  'history:get',
  'history:clear',
  'panel:open',
]);

export function registerRuntimeHandlers(): void {
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!isRuntimeMessage(message)) return undefined;

    void handleRuntimeMessage(message)
      .then((data) => sendResponse({ ok: true, data } satisfies RuntimeResponse))
      .catch((error: unknown) =>
        sendResponse({ ok: false, error: toAppErrorShape(error) } satisfies RuntimeResponse),
      );

    // 异步 sendResponse 必须在监听器里同步返回 true，否则消息通道会关闭。
    return true;
  });
}

export async function handleRuntimeMessage(message: RuntimeMessage): Promise<unknown> {
  switch (message.type) {
    case 'capture:all':
      return captureAll(message.options);
    case 'decode:start':
      return decodeStart(message.capture, message.settings);
    case 'endpoint:probe':
      return probeEndpoint(message.config);
    case 'settings:get':
      return getSettings();
    case 'settings:save':
      await saveSettings(message.settings);
      return message.settings;
    case 'history:list':
      return listHistory();
    case 'history:get':
      return getHistory(message.id);
    case 'history:clear':
      await clearHistory();
      return { cleared: true };
    case 'panel:open':
      return openPanel();
    default: {
      const unreachable: never = message;
      throw new AppError('UNKNOWN', `未知消息类型: ${String(unreachable)}`);
    }
  }
}

export function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type: unknown }).type === 'string' &&
    RUNTIME_MESSAGE_TYPES.has((value as { type: string }).type)
  );
}

async function captureAll(options: ImageOptions): Promise<CaptureResult> {
  const tabId = await getActiveTabId();
  const note = await requestNoteCapture(tabId);
  const images = await captureImages({ tabId, note, options });

  return { note, images };
}

async function getActiveTabId(): Promise<number> {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];

  if (!tab || tab.id === undefined) {
    throw new AppError('NOT_SUPPORTED_PAGE', '找不到当前活动标签页');
  }
  if (!tab.url || !isSupportedPage(tab.url)) {
    throw new AppError('NOT_SUPPORTED_PAGE', '当前页面不是支持的小红书笔记页');
  }

  return tab.id;
}

async function requestNoteCapture(tabId: number): Promise<NoteSample> {
  const message: ContentMessage = { type: 'capture:note' };

  let response: ContentResponse | undefined;
  try {
    response = (await browser.tabs.sendMessage(tabId, message)) as ContentResponse | undefined;
  } catch (error) {
    throw new AppError(
      'CAPTURE_FAILED',
      '无法联系页面内容脚本，请刷新页面后重试',
      error instanceof Error ? error.message : String(error),
    );
  }

  if (!response) {
    throw new AppError('CAPTURE_FAILED', '页面内容脚本没有响应，请刷新页面后重试');
  }
  if (!response.ok) {
    throw new AppError(response.error.code, response.error.message, response.error.details);
  }

  return response.data;
}

async function decodeStart(
  capture: CaptureResult,
  settings: Settings,
): Promise<{ blueprint: Blueprint; markdown: string }> {
  const blueprint = await decodeCapture(settings.endpoint, capture);
  const markdown = renderMarkdown(blueprint);

  await addHistory({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    note: capture.note,
    blueprint,
    markdown,
  });

  return { blueprint, markdown };
}

async function openPanel(): Promise<{ opened: true }> {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tabId = tabs[0]?.id;

  if (tabId === undefined) {
    throw new AppError('PERMISSION_DENIED', '无法自动打开侧边栏，请点击工具栏图标');
  }

  try {
    await browser.sidePanel.open({ tabId });
  } catch (error) {
    throw new AppError(
      'PERMISSION_DENIED',
      '无法自动打开侧边栏，请点击工具栏图标',
      error instanceof Error ? error.message : String(error),
    );
  }

  return { opened: true };
}
