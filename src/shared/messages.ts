import type { CaptureResult, EndpointConfig, ImageOptions, Settings } from './domain';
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

export interface MainWorldResponseEvent {
  source: 'inspiredecode:main';
  type: 'network-response';
  payload: {
    url: string;
    body: unknown;
    at: number;
  };
}
