import type { HistoryEntry, Settings } from '../shared';

export async function getSettings(): Promise<Settings> {
  throw new Error('NotImplemented: getSettings');
}

export async function saveSettings(settings: Settings): Promise<void> {
  throw new Error('NotImplemented: saveSettings');
}

export async function listHistory(): Promise<HistoryEntry[]> {
  throw new Error('NotImplemented: listHistory');
}

export async function getHistory(id: string): Promise<HistoryEntry | null> {
  throw new Error('NotImplemented: getHistory');
}

export async function addHistory(entry: HistoryEntry): Promise<void> {
  throw new Error('NotImplemented: addHistory');
}

export async function clearHistory(): Promise<void> {
  throw new Error('NotImplemented: clearHistory');
}

export async function getDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  throw new Error('NotImplemented: getDirectoryHandle');
}

export async function saveDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  throw new Error('NotImplemented: saveDirectoryHandle');
}
