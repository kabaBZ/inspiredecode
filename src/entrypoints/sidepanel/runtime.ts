import { browser } from 'wxt/browser';
import type { ErrorCode, RuntimeMessage, RuntimeResponse } from '../../shared';

/** 后台返回 ok:false，或消息通道本身失败时抛出。 */
export class RuntimeCallError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'RuntimeCallError';
    this.code = code;
  }
}

/** 发送 RuntimeMessage 并解包 RuntimeResponse；失败时统一抛 RuntimeCallError。 */
export async function sendRuntime<T>(message: RuntimeMessage): Promise<T> {
  let response: RuntimeResponse<T> | undefined;
  try {
    response = (await browser.runtime.sendMessage(message)) as RuntimeResponse<T> | undefined;
  } catch (error) {
    throw new RuntimeCallError('UNKNOWN', error instanceof Error ? error.message : String(error));
  }

  if (!response) {
    throw new RuntimeCallError('UNKNOWN', '后台没有响应');
  }
  if (!response.ok) {
    throw new RuntimeCallError(response.error.code, response.error.message);
  }
  return response.data;
}
