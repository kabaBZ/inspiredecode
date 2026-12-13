import type { ImageRect, NoteImage } from '../shared';

export interface Size {
  width: number;
  height: number;
}

/** 截屏图中的裁剪区域，单位为设备像素（截图位图的坐标）。 */
export interface CropRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 按长边上限等比缩放，只缩不放。
 * 尺寸非法（0、负数、非有限值）或 longEdge 非法时返回 0×0，由调用方判定失败。
 */
export function computeTargetSize(width: number, height: number, longEdge: number): Size {
  if (!isPositiveFinite(width) || !isPositiveFinite(height) || !isPositiveFinite(longEdge)) {
    return { width: 0, height: 0 };
  }

  const scale = Math.min(1, longEdge / Math.max(width, height));
  if (scale === 1) {
    return { width: Math.round(width), height: Math.round(height) };
  }

  // 极端长宽比下短边可能四舍五入为 0，画布尺寸至少为 1。
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * 把视口坐标（CSS 像素）的矩形换算成截屏位图坐标（设备像素）并夹到视口内。
 * 完全在视口外或尺寸无效时返回 null；部分越界时返回裁剪后的可见区域。
 */
export function cropRect(
  rect: ImageRect,
  viewportWidth: number,
  viewportHeight: number,
  dpr: number,
): CropRegion | null {
  if (
    !isPositiveFinite(rect.width) ||
    !isPositiveFinite(rect.height) ||
    !isPositiveFinite(viewportWidth) ||
    !isPositiveFinite(viewportHeight) ||
    !isPositiveFinite(dpr)
  ) {
    return null;
  }

  const left = Math.max(0, Math.round(rect.x * dpr));
  const top = Math.max(0, Math.round(rect.y * dpr));
  const right = Math.min(Math.round(viewportWidth * dpr), Math.round((rect.x + rect.width) * dpr));
  const bottom = Math.min(
    Math.round(viewportHeight * dpr),
    Math.round((rect.y + rect.height) * dpr),
  );

  if (right <= left || bottom <= top) {
    return null;
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** 按 index 升序取前 maxImages 张；不修改入参。 */
export function selectImages(images: readonly NoteImage[], maxImages: number): NoteImage[] {
  if (!Number.isFinite(maxImages) || maxImages <= 0) {
    return [];
  }
  return [...images].sort((a, b) => a.index - b.index).slice(0, Math.floor(maxImages));
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}
