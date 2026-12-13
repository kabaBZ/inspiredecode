import type { NoteSample } from '../../shared';

export function isSupportedPage(url: string): boolean {
  throw new Error('NotImplemented: isSupportedPage');
}

export interface NoteCollector {
  ingestResponse(url: string, body: unknown): void;
  readSsrState(): NoteSample | null;
  readDom(): NoteSample | null;
  getLatest(): NoteSample | null;
}

export function createNoteCollector(): NoteCollector {
  throw new Error('NotImplemented: createNoteCollector');
}
