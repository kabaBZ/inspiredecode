import { browser } from 'wxt/browser';
import { AppError } from '../shared';
import type { CapturedImage, ImageOptions, NoteImage, NoteSample } from '../shared';
import { blobToBase64 } from './base64';
import { computeTargetSize, cropRect, selectImages } from './geometry';
import type { CropRegion, Size } from './geometry';

export { bytesToBase64 } from './base64';
export { computeTargetSize, cropRect, selectImages } from './geometry';
export type { CropRegion, Size } from './geometry';

export interface CaptureImagesInput {
  tabId: number;
  note: NoteSample;
  options: ImageOptions;
}

interface CaptureFailure {
  index: number;
  message: string;
}

export async function captureImages(input: CaptureImagesInput): Promise<CapturedImage[]> {
  const selected = selectImages(input.note.images, input.options.maxImages);
  if (selected.length === 0) {
    throw new AppError('CAPTURE_FAILED', '笔记中没有可取的图片', { errors: [] });
  }

  const screenshot = createScreenshotSource(input.tabId);
  const captured: CapturedImage[] = [];
  const failures: CaptureFailure[] = [];

  for (const image of selected) {
    try {
      captured.push(await captureOne(image, input.options, screenshot));
    } catch (error) {
      failures.push({ index: image.index, message: toMessage(error) });
    }
  }

  await screenshot.close();

  if (captured.length === 0) {
    throw new AppError('CAPTURE_FAILED', '全部图片取证失败', { errors: failures });
  }
  return captured;
}

async function captureOne(
  image: NoteImage,
  options: ImageOptions,
  screenshot: ScreenshotSource,
): Promise<CapturedImage> {
  const attempts: string[] = [];

  if (image.url) {
    try {
      return await captureFromUrl(image, image.url, options);
    } catch (error) {
      attempts.push(`原图拉取失败：${toMessage(error)}`);
    }
  } else {
    attempts.push('缺少原图地址');
  }

  if (!image.rect) {
    attempts.push('缺少截屏区域');
    throw new Error(attempts.join('；'));
  }

  try {
    const viewport = await screenshot.get();
    return await captureFromScreenshot(image, image.rect, options, viewport);
  } catch (error) {
    attempts.push(`截屏兜底失败：${toMessage(error)}`);
    throw new Error(attempts.join('；'));
  }
}

async function captureFromUrl(
  image: NoteImage,
  url: string,
  options: ImageOptions,
): Promise<CapturedImage> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const bitmap = await createImageBitmap(await response.blob());
  try {
    const target = computeTargetSize(bitmap.width, bitmap.height, options.longEdge);
    if (target.width === 0 || target.height === 0) {
      throw new Error('原图尺寸无效');
    }
    return await encodeJpeg(
      bitmap,
      { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
      target,
      image.index,
      options.jpegQuality,
    );
  } finally {
    bitmap.close();
  }
}

async function captureFromScreenshot(
  image: NoteImage,
  rect: NonNullable<NoteImage['rect']>,
  options: ImageOptions,
  viewport: ImageBitmap,
): Promise<CapturedImage> {
  const dpr = rect.dpr > 0 ? rect.dpr : 1;
  // 截屏位图是设备像素；换算回 CSS 视口尺寸后再交给 cropRect 计算。
  const region = cropRect(rect, viewport.width / dpr, viewport.height / dpr, dpr);
  if (!region) {
    throw new Error('截屏区域超出视口或尺寸无效');
  }

  const target = computeTargetSize(region.width, region.height, options.longEdge);
  if (target.width === 0 || target.height === 0) {
    throw new Error('截屏区域尺寸无效');
  }
  return encodeJpeg(viewport, region, target, image.index, options.jpegQuality);
}

async function encodeJpeg(
  source: ImageBitmap,
  region: CropRegion,
  target: Size,
  index: number,
  quality: number,
): Promise<CapturedImage> {
  const canvas = new OffscreenCanvas(target.width, target.height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建离屏画布');
  }
  context.drawImage(
    source,
    region.x,
    region.y,
    region.width,
    region.height,
    0,
    0,
    target.width,
    target.height,
  );

  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  if (blob.type !== 'image/jpeg') {
    throw new Error(`编码结果不是 JPEG：${blob.type || '未知类型'}`);
  }
  return {
    index,
    dataUrl: `data:image/jpeg;base64,${await blobToBase64(blob)}`,
    width: target.width,
    height: target.height,
  };
}

interface ScreenshotSource {
  /** 懒加载当前视口截图；整批只截一次，避免 captureVisibleTab 的频率限制。 */
  get(): Promise<ImageBitmap>;
  close(): Promise<void>;
}

function createScreenshotSource(tabId: number): ScreenshotSource {
  let pending: Promise<ImageBitmap> | undefined;

  return {
    get() {
      pending ??= loadScreenshot(tabId);
      return pending;
    },
    async close() {
      if (!pending) {
        return;
      }
      // 截图失败时没有位图可释放，错误已由对应的取证失败记录。
      const bitmap = await pending.catch(() => null);
      bitmap?.close();
    },
  };
}

async function loadScreenshot(tabId: number): Promise<ImageBitmap> {
  const tab = await browser.tabs.get(tabId);
  if (tab.windowId === undefined) {
    throw new Error('找不到标签页所在窗口');
  }
  // Chrome 的 captureVisibleTab 第一个参数是 windowId，不是 tabId，先由 tabId 解析。
  const dataUrl = await browser.tabs.captureVisibleTab(tab.windowId, {
    format: 'jpeg',
    quality: 85,
  });
  const response = await fetch(dataUrl);
  return createImageBitmap(await response.blob());
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
