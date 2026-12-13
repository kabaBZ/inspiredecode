import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sanitizeFilename: vi.fn((name: string) => name.replace(/[^A-Za-z0-9_-]/g, '_')),
}));

vi.mock('../blueprint', () => ({
  sanitizeFilename: mocks.sanitizeFilename,
}));

import type { Blueprint, CapturedImage, NoteSample } from '../shared';
import {
  AGENT_INSTRUCTIONS_FILE,
  BLUEPRINT_JSON_FILE,
  BLUEPRINT_MARKDOWN_FILE,
  CONTACT_SHEET_FILE,
  IMAGES_FOLDER,
  buildBundleFolderName,
  computeContactSheetLayout,
  contactSheetCellPosition,
  copyMarkdown,
  dataUrlToBlob,
  exportBundle,
  imageFilename,
  pickDirectory,
} from './index';
import type { ExportBundle } from './index';

const NOTE: NoteSample = {
  platform: 'xiaohongshu',
  url: 'https://www.xiaohongshu.com/explore/note-1',
  noteId: 'note-1',
  title: '标题',
  desc: '正文',
  tags: ['话题'],
  author: { name: '作者' },
  stats: { likes: 1 },
  comments: [],
  images: [],
  capturedAt: '2026-12-13T00:00:00.000Z',
};

const BLUEPRINT: Blueprint = {
  version: '1.0',
  sample: {
    platform: 'xiaohongshu',
    url: NOTE.url,
    imageCount: 2,
    tags: ['话题'],
    stats: { likes: 1 },
  },
  diagnosis: { hook: 'h', audience: 'a', emotion: 'e', whyItWorks: 'w', commentBait: 'c' },
  carousel: [],
  copy: { title: 't', body: 'b', hashtags: [] },
  execution: ['step'],
};

const IMAGES: CapturedImage[] = [
  { index: 0, dataUrl: 'data:image/jpeg;base64,AAAA', width: 400, height: 200 },
  { index: 1, dataUrl: 'data:image/jpeg;base64,BBBB', width: 200, height: 400 },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('export path helpers', () => {
  it('builds the bundle folder name from a sanitized note id', () => {
    expect(buildBundleFolderName('note 1/2')).toBe('inspiredecode_note_1_2');
    expect(mocks.sanitizeFilename).toHaveBeenCalledWith('note 1/2');
  });

  it('numbers image files with two digits', () => {
    expect(imageFilename(0)).toBe('01.jpg');
    expect(imageFilename(9)).toBe('10.jpg');
  });
});

describe('contact sheet layout', () => {
  it('uses one column for a single image', () => {
    expect(computeContactSheetLayout(1)).toMatchObject({
      columns: 1,
      rows: 1,
      width: 320 + 2 * 16,
      height: 320 + 28 + 2 * 16,
    });
  });

  it('uses two columns for two to four images', () => {
    expect(computeContactSheetLayout(2)).toMatchObject({
      columns: 2,
      rows: 1,
      width: 2 * 320 + 3 * 16,
    });
    expect(computeContactSheetLayout(4)).toMatchObject({ columns: 2, rows: 2 });
  });

  it('uses three columns for five or more images', () => {
    expect(computeContactSheetLayout(5)).toMatchObject({
      columns: 3,
      rows: 2,
      width: 3 * 320 + 4 * 16,
    });
    expect(computeContactSheetLayout(9)).toMatchObject({ columns: 3, rows: 3 });
  });

  it('treats zero images as a single empty cell', () => {
    expect(computeContactSheetLayout(0)).toMatchObject({ columns: 1, rows: 1 });
  });

  it('positions cells row by row', () => {
    const layout = computeContactSheetLayout(4);

    expect(contactSheetCellPosition(0, layout)).toEqual({ x: 16, y: 16 });
    expect(contactSheetCellPosition(1, layout)).toEqual({ x: 16 + 320 + 16, y: 16 });
    expect(contactSheetCellPosition(2, layout)).toEqual({
      x: 16,
      y: 16 + 320 + 28 + 16,
    });
    expect(contactSheetCellPosition(3, layout)).toEqual({
      x: 16 + 320 + 16,
      y: 16 + 320 + 28 + 16,
    });
  });
});

describe('dataUrlToBlob', () => {
  it('decodes a base64 data URL into a typed blob', async () => {
    const blob = dataUrlToBlob('data:image/png;base64,iVBORw0KGgo=');

    expect(blob.type).toBe('image/png');
    expect(blob.size).toBeGreaterThan(0);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  });

  it('rejects values that are not data URLs', () => {
    expect(() => dataUrlToBlob('https://example.com/a.jpg')).toThrowError(
      expect.objectContaining({ code: 'EXPORT_FAILED' }),
    );
  });
});

describe('pickDirectory', () => {
  it('uses the user gesture picker in readwrite mode', async () => {
    const handle = { kind: 'directory' } as unknown as FileSystemDirectoryHandle;
    const showDirectoryPicker = vi.fn().mockResolvedValue(handle);
    vi.stubGlobal('window', { showDirectoryPicker });

    await expect(pickDirectory()).resolves.toBe(handle);
    expect(showDirectoryPicker).toHaveBeenCalledWith({ mode: 'readwrite' });
  });

  it('returns null when the user cancels', async () => {
    vi.stubGlobal('window', {
      showDirectoryPicker: vi
        .fn()
        .mockRejectedValue(new DOMException('cancelled', 'AbortError')),
    });

    await expect(pickDirectory()).resolves.toBeNull();
  });

  it('raises EXPORT_FAILED for other picker errors', async () => {
    vi.stubGlobal('window', {
      showDirectoryPicker: vi.fn().mockRejectedValue(new Error('denied')),
    });

    await expect(pickDirectory()).rejects.toMatchObject({ code: 'EXPORT_FAILED' });
  });
});

describe('copyMarkdown', () => {
  it('writes the markdown to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await copyMarkdown('# blueprint');

    expect(writeText).toHaveBeenCalledWith('# blueprint');
  });

  it('raises EXPORT_FAILED when the clipboard rejects', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('blocked')) },
    });

    await expect(copyMarkdown('# blueprint')).rejects.toMatchObject({ code: 'EXPORT_FAILED' });
  });
});

describe('exportBundle', () => {
  it('writes the material bundle structure into the chosen directory', async () => {
    const context = {
      fillStyle: '',
      font: '',
      textAlign: '',
      textBaseline: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillText: vi.fn(),
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toBlob: vi.fn((callback: (blob: Blob | null) => void) => {
        callback(new Blob(['sheet'], { type: 'image/jpeg' }));
      }),
    };
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 400;
        naturalHeight = 200;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );

    const root = new FakeDirectory();
    const bundle: ExportBundle = {
      note: NOTE,
      images: IMAGES,
      blueprint: BLUEPRINT,
      markdown: '# blueprint',
      agentInstructions: '# agent',
    };

    await exportBundle(bundle, root as unknown as FileSystemDirectoryHandle);

    const folder = root.directories.get('inspiredecode_note-1');
    expect(folder).toBeDefined();
    const imagesFolder = folder?.directories.get(IMAGES_FOLDER);
    expect(imagesFolder?.files.get('01.jpg')).toBeInstanceOf(Blob);
    expect(imagesFolder?.files.get('02.jpg')).toBeInstanceOf(Blob);
    expect(folder?.files.get(CONTACT_SHEET_FILE)).toBeInstanceOf(Blob);
    expect(await readText(folder?.files.get(BLUEPRINT_MARKDOWN_FILE))).toBe('# blueprint');
    expect(JSON.parse(await readText(folder?.files.get(BLUEPRINT_JSON_FILE)))).toEqual(BLUEPRINT);
    expect(await readText(folder?.files.get(AGENT_INSTRUCTIONS_FILE))).toBe('# agent');

    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(context.fillText).toHaveBeenCalledWith('01', expect.any(Number), expect.any(Number));
    expect(context.fillText).toHaveBeenCalledWith('02', expect.any(Number), expect.any(Number));
    expect(canvas.width).toBe(computeContactSheetLayout(2).width);
  });

  it('wraps write failures as EXPORT_FAILED', async () => {
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: vi.fn(() => ({
          fillStyle: '',
          font: '',
          textAlign: '',
          textBaseline: '',
          fillRect: vi.fn(),
          drawImage: vi.fn(),
          fillText: vi.fn(),
        })),
        toBlob: vi.fn((callback: (blob: Blob | null) => void) => callback(new Blob(['x']))),
      })),
    });
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1;
        naturalHeight = 1;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );

    const root = new FakeDirectory();
    root.getDirectoryHandle = vi.fn().mockRejectedValue(new Error('permission'));

    await expect(
      exportBundle(
        {
          note: NOTE,
          images: IMAGES,
          blueprint: BLUEPRINT,
          markdown: '# blueprint',
          agentInstructions: '# agent',
        },
        root as unknown as FileSystemDirectoryHandle,
      ),
    ).rejects.toMatchObject({ code: 'EXPORT_FAILED', details: 'permission' });
  });
});

class FakeDirectory {
  files = new Map<string, Blob | string>();
  directories = new Map<string, FakeDirectory>();

  async getDirectoryHandle(name: string): Promise<FakeDirectory> {
    let child = this.directories.get(name);
    if (!child) {
      child = new FakeDirectory();
      this.directories.set(name, child);
    }
    return child;
  }

  async getFileHandle(name: string) {
    return {
      createWritable: async () => ({
        write: async (data: Blob | string) => {
          this.files.set(name, data);
        },
        close: async () => {},
      }),
    };
  }
}

async function readText(file: Blob | string | undefined): Promise<string> {
  if (file === undefined) throw new Error('file is missing');
  return typeof file === 'string' ? file : file.text();
}
