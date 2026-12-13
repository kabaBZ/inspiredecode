import { sanitizeFilename } from '../blueprint';
import { AppError } from '../shared';
import type { Blueprint, CapturedImage, NoteSample } from '../shared';

export interface ExportBundle {
  note: NoteSample;
  images: CapturedImage[];
  blueprint: Blueprint;
  markdown: string;
  agentInstructions: string;
}

export const BUNDLE_PREFIX = 'inspiredecode_';
export const IMAGES_FOLDER = 'images';
export const CONTACT_SHEET_FILE = 'contact_sheet.jpg';
export const BLUEPRINT_MARKDOWN_FILE = 'blueprint.md';
export const BLUEPRINT_JSON_FILE = 'blueprint.json';
export const AGENT_INSTRUCTIONS_FILE = 'agent-instructions.md';

export const CONTACT_SHEET_CELL_SIZE = 320;
export const CONTACT_SHEET_GAP = 16;
export const CONTACT_SHEET_LABEL_HEIGHT = 28;
const CONTACT_SHEET_JPEG_QUALITY = 0.85;

declare global {
  interface Window {
    showDirectoryPicker(options?: {
      mode?: 'read' | 'readwrite';
    }): Promise<FileSystemDirectoryHandle>;
  }
}

export interface ContactSheetLayout {
  columns: number;
  rows: number;
  cellSize: number;
  labelHeight: number;
  gap: number;
  width: number;
  height: number;
}

/** 素材包目录名；noteId 经模块 C 的 sanitizeFilename 转成 ASCII。 */
export function buildBundleFolderName(noteId: string): string {
  return `${BUNDLE_PREFIX}${sanitizeFilename(noteId)}`;
}

/** 图片按轮播顺序编号为 01.jpg、02.jpg… */
export function imageFilename(index: number): string {
  return `${String(index + 1).padStart(2, '0')}.jpg`;
}

/** 拼图网格：1 张单列，2–4 张两列，5 张以上三列。 */
export function computeContactSheetLayout(
  count: number,
  cellSize = CONTACT_SHEET_CELL_SIZE,
  gap = CONTACT_SHEET_GAP,
  labelHeight = CONTACT_SHEET_LABEL_HEIGHT,
): ContactSheetLayout {
  const itemCount = Math.max(1, Math.floor(count));
  const columns = itemCount === 1 ? 1 : itemCount <= 4 ? 2 : 3;
  const rows = Math.ceil(itemCount / columns);

  return {
    columns,
    rows,
    cellSize,
    gap,
    labelHeight,
    width: columns * cellSize + (columns + 1) * gap,
    height: rows * (cellSize + labelHeight) + (rows + 1) * gap,
  };
}

export function contactSheetCellPosition(
  index: number,
  layout: ContactSheetLayout,
): { x: number; y: number } {
  const column = index % layout.columns;
  const row = Math.floor(index / layout.columns);

  return {
    x: layout.gap + column * (layout.cellSize + layout.gap),
    y: layout.gap + row * (layout.cellSize + layout.labelHeight + layout.gap),
  };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const separator = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || separator === -1) {
    throw new AppError('EXPORT_FAILED', '图片数据不是有效的 data URL');
  }

  const metadata = dataUrl.slice('data:'.length, separator);
  const payload = dataUrl.slice(separator + 1);
  const [mime = 'image/jpeg', ...flags] = metadata.split(';');
  const bytes = flags.includes('base64')
    ? base64ToBytes(payload)
    : new TextEncoder().encode(decodeURIComponent(payload));

  return new Blob([bytes], { type: mime || 'image/jpeg' });
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await window.showDirectoryPicker({ mode: 'readwrite' });
  } catch (error) {
    // 用户主动取消不是错误，交给调用方回落到复制 Markdown。
    if (isAbortError(error)) return null;
    throw new AppError(
      'EXPORT_FAILED',
      '无法打开目录选择器',
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function exportBundle(
  bundle: ExportBundle,
  dir: FileSystemDirectoryHandle,
): Promise<void> {
  try {
    const folder = await dir.getDirectoryHandle(buildBundleFolderName(bundle.note.noteId), {
      create: true,
    });
    const imagesFolder = await folder.getDirectoryHandle(IMAGES_FOLDER, { create: true });

    for (let index = 0; index < bundle.images.length; index += 1) {
      const image = bundle.images[index];
      if (!image) continue;
      await writeFile(imagesFolder, imageFilename(index), dataUrlToBlob(image.dataUrl));
    }

    await writeFile(folder, CONTACT_SHEET_FILE, await renderContactSheet(bundle.images));
    await writeFile(
      folder,
      BLUEPRINT_MARKDOWN_FILE,
      textBlob(bundle.markdown, 'text/markdown;charset=utf-8'),
    );
    await writeFile(
      folder,
      BLUEPRINT_JSON_FILE,
      textBlob(JSON.stringify(bundle.blueprint, null, 2), 'application/json;charset=utf-8'),
    );
    await writeFile(
      folder,
      AGENT_INSTRUCTIONS_FILE,
      textBlob(bundle.agentInstructions, 'text/markdown;charset=utf-8'),
    );
  } catch (error) {
    throw error instanceof AppError
      ? error
      : new AppError(
          'EXPORT_FAILED',
          '导出素材包失败',
          error instanceof Error ? error.message : String(error),
        );
  }
}

export async function copyMarkdown(markdown: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(markdown);
  } catch (error) {
    throw new AppError(
      'EXPORT_FAILED',
      '复制 Markdown 失败',
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function renderContactSheet(images: readonly CapturedImage[]): Promise<Blob> {
  const layout = computeContactSheetLayout(images.length);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;

  const context = canvas.getContext('2d');
  if (!context) throw new AppError('EXPORT_FAILED', '无法创建拼图画布');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, layout.width, layout.height);

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    if (!image) continue;
    const bitmap = await decodeImage(image.dataUrl);
    const position = contactSheetCellPosition(index, layout);
    drawContained(context, bitmap, position.x, position.y, layout.cellSize, layout.cellSize);
    drawIndexLabel(
      context,
      index + 1,
      position.x,
      position.y + layout.cellSize,
      layout,
    );
  }

  return canvasToBlob(canvas);
}

function drawContained(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  boxWidth: number,
  boxHeight: number,
): void {
  const { naturalWidth, naturalHeight } = image;
  if (naturalWidth === 0 || naturalHeight === 0) return;

  const scale = Math.min(boxWidth / naturalWidth, boxHeight / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  context.drawImage(
    image,
    x + (boxWidth - width) / 2,
    y + (boxHeight - height) / 2,
    width,
    height,
  );
}

function drawIndexLabel(
  context: CanvasRenderingContext2D,
  index: number,
  x: number,
  y: number,
  layout: ContactSheetLayout,
): void {
  context.fillStyle = '#111827';
  context.font = `600 ${Math.round(layout.labelHeight * 0.6)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(
    String(index).padStart(2, '0'),
    x + layout.cellSize / 2,
    y + layout.labelHeight / 2,
  );
}

function decodeImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new AppError('EXPORT_FAILED', '无法解码取证图片'));
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new AppError('EXPORT_FAILED', '生成拼图失败'));
      },
      'image/jpeg',
      CONTACT_SHEET_JPEG_QUALITY,
    );
  });
}

async function writeFile(
  directory: FileSystemDirectoryHandle,
  name: string,
  data: Blob,
): Promise<void> {
  const handle = await directory.getFileHandle(name, { create: true });
  const stream = await handle.createWritable();
  await stream.write(data);
  await stream.close();
}

function textBlob(content: string, type: string): Blob {
  return new Blob([content], { type });
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: unknown }).name === 'AbortError'
  );
}
