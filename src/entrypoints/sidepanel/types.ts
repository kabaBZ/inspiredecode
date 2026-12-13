import type { Blueprint, ProbeResult } from '../../shared';

/** 统一的用户可见提示：错误或普通信息。 */
export interface Notice {
  kind: 'error' | 'info';
  text: string;
}

export type ProbeState =
  | { status: 'idle' }
  | { status: 'probing' }
  | { status: 'success'; result: ProbeResult }
  | { status: 'error'; message: string };

/** `decode:start` 的返回结构，与 docs/architecture.md 4.5 一致。 */
export interface DecodeResult {
  blueprint: Blueprint;
  markdown: string;
}
