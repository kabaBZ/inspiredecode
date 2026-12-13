import { browser } from 'wxt/browser';
import { AppError, DEFAULT_OPTIONS, HISTORY_LIMIT } from '../shared';
import type { HistoryEntry, Settings } from '../shared';

export const SETTINGS_KEY = 'inspiredecode:settings';
export const HISTORY_KEY = 'inspiredecode:history';

const DATABASE_NAME = 'inspiredecode';
const DATABASE_VERSION = 1;
const HANDLE_STORE = 'handles';
const EXPORT_DIR_KEY = 'export-dir';
const EMPTY_ENDPOINT = { baseUrl: '', apiKey: '', model: '' } as const;

export async function getSettings(): Promise<Settings> {
  try {
    const stored = await browser.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(stored[SETTINGS_KEY]);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  try {
    await browser.storage.local.set({ [SETTINGS_KEY]: settings });
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function listHistory(): Promise<HistoryEntry[]> {
  try {
    const stored = await browser.storage.local.get(HISTORY_KEY);
    const history = stored[HISTORY_KEY];
    return Array.isArray(history) ? (history as HistoryEntry[]) : [];
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function getHistory(id: string): Promise<HistoryEntry | null> {
  const history = await listHistory();
  return history.find((entry) => entry.id === id) ?? null;
}

export async function addHistory(entry: HistoryEntry): Promise<void> {
  try {
    const existing = await listHistory();
    await browser.storage.local.set({ [HISTORY_KEY]: mergeHistory(existing, entry) });
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function clearHistory(): Promise<void> {
  try {
    await browser.storage.local.remove(HISTORY_KEY);
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function getDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(HANDLE_STORE, 'readonly');
      const stored = await requestResult(transaction.objectStore(HANDLE_STORE).get(EXPORT_DIR_KEY));
      return (stored as FileSystemDirectoryHandle | undefined) ?? null;
    } finally {
      database.close();
    }
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function saveDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(HANDLE_STORE, 'readwrite');
      transaction.objectStore(HANDLE_STORE).put(handle, EXPORT_DIR_KEY);
      await transactionComplete(transaction);
    } finally {
      database.close();
    }
  } catch (error) {
    throw toStorageError(error);
  }
}

/** 合并默认值与已存设置；存储里的畸形字段回落到默认值。 */
export function normalizeSettings(raw: unknown): Settings {
  const value = isRecord(raw) ? raw : {};
  const endpoint = isRecord(value.endpoint) ? value.endpoint : {};
  const options = isRecord(value.options) ? value.options : {};

  return {
    endpoint: {
      baseUrl: readString(endpoint.baseUrl, EMPTY_ENDPOINT.baseUrl),
      apiKey: readString(endpoint.apiKey, EMPTY_ENDPOINT.apiKey),
      model: readString(endpoint.model, EMPTY_ENDPOINT.model),
      ...(isStringRecord(endpoint.headers) ? { headers: endpoint.headers } : {}),
    },
    options: {
      maxImages: readNumber(options.maxImages, DEFAULT_OPTIONS.maxImages),
      longEdge: readNumber(options.longEdge, DEFAULT_OPTIONS.longEdge),
      jpegQuality: readNumber(options.jpegQuality, DEFAULT_OPTIONS.jpegQuality),
    },
  };
}

/** 新条目置顶、按 id 去重，并裁到历史上限。 */
export function mergeHistory(
  existing: readonly HistoryEntry[],
  entry: HistoryEntry,
): HistoryEntry[] {
  return [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, HISTORY_LIMIT);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string');
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toStorageError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError(
    'STORAGE_ERROR',
    '存储读写失败',
    error instanceof Error ? error.message : String(error),
  );
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(HANDLE_STORE)) {
        database.createObjectStore(HANDLE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB 事务失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB 事务中止'));
  });
}
