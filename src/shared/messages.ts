import type { CaptureResult, EndpointConfig, ImageOptions, NoteSample, Settings } from './domain';
import type { AppErrorShape } from './errors';

export type RuntimeMessage =
  | { type: 'capture:all'; options: ImageOptions }
  | { type: 'decode:start'; capture: CaptureResult; settings: Settings }
  | { type: 'endpoint:probe'; config: EndpointConfig }
  | { type: 'settings:get' }
  | { type: 'settings:save'; settings: Settings }
  | { type: 'history:list' }
  | { type: 'history:get'; id: string }
  | { type: 'history:clear' }
  | { type: 'panel:open' };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorShape };

/** 后台 → 内容脚本的消息。 */
export type ContentMessage = { type: 'capture:note' };

/** 内容脚本响应后台的消息。 */
export type ContentResponse = RuntimeResponse<NoteSample>;

export interface MainWorldResponseEvent {
  source: 'inspiredecode:main';
  type: 'network-response';
  payload: {
    url: string;
    body: unknown;
    at: number;
  };
}

/** MAIN world 转发的 SSR 初始状态；ISOLATED world 读不到页面全局，只能这样取。 */
export interface MainWorldSsrEvent {
  source: 'inspiredecode:main';
  type: 'ssr-state';
  payload: {
    state: unknown;
    at: number;
  };
}

export type MainWorldEvent = MainWorldResponseEvent | MainWorldSsrEvent;
