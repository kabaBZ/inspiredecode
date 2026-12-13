import { describe, expect, it } from 'vitest';
import type { ImageRect, NoteImage } from '../shared';
import { computeTargetSize, cropRect, selectImages } from './geometry';

describe('computeTargetSize', () => {
  it('scales a landscape image down to the long edge', () => {
    expect(computeTargetSize(2000, 1000, 1024)).toEqual({ width: 1024, height: 512 });
  });

  it('scales a portrait image down to the long edge', () => {
    expect(computeTargetSize(1000, 2000, 1024)).toEqual({ width: 512, height: 1024 });
  });

  it('never upscales an image smaller than the long edge', () => {
    expect(computeTargetSize(800, 600, 1024)).toEqual({ width: 800, height: 600 });
  });

  it('keeps the long edge exactly when it already matches', () => {
    expect(computeTargetSize(1024, 768, 1024)).toEqual({ width: 1024, height: 768 });
  });

  it('rounds to whole pixels and keeps a minimum short edge of 1', () => {
    expect(computeTargetSize(4000, 10, 100)).toEqual({ width: 100, height: 1 });
  });

  it('returns 0x0 for zero dimensions', () => {
    expect(computeTargetSize(0, 100, 1024)).toEqual({ width: 0, height: 0 });
    expect(computeTargetSize(100, 0, 1024)).toEqual({ width: 0, height: 0 });
  });

  it('returns 0x0 for negative or non-finite values', () => {
    expect(computeTargetSize(-1, 100, 1024)).toEqual({ width: 0, height: 0 });
    expect(computeTargetSize(100, 100, 0)).toEqual({ width: 0, height: 0 });
    expect(computeTargetSize(Number.NaN, 100, 1024)).toEqual({ width: 0, height: 0 });
    expect(computeTargetSize(100, 100, Number.POSITIVE_INFINITY)).toEqual({ width: 0, height: 0 });
  });
});

describe('cropRect', () => {
  const rect = (values: Partial<ImageRect> = {}): ImageRect => ({
    x: 10,
    y: 20,
    width: 100,
    height: 50,
    dpr: 2,
    ...values,
  });

  it('converts CSS pixels to device pixels', () => {
    expect(cropRect(rect(), 1000, 800, 2)).toEqual({ x: 20, y: 40, width: 200, height: 100 });
  });

  it('uses the supplied dpr', () => {
    expect(cropRect(rect({ dpr: 1 }), 1000, 800, 1)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });

  it('clamps a partially visible rect to the viewport', () => {
    expect(cropRect(rect({ x: -10, y: -5, dpr: 1 }), 800, 600, 1)).toEqual({
      x: 0,
      y: 0,
      width: 90,
      height: 45,
    });
  });

  it('returns null when the rect is fully outside the viewport', () => {
    expect(cropRect(rect({ x: 900, y: 20, dpr: 1 }), 800, 600, 1)).toBeNull();
    expect(cropRect(rect({ x: 10, y: 700, dpr: 1 }), 800, 600, 1)).toBeNull();
  });

  it('returns null for invalid sizes', () => {
    expect(cropRect(rect({ width: 0 }), 800, 600, 1)).toBeNull();
    expect(cropRect(rect({ height: -10 }), 800, 600, 1)).toBeNull();
    expect(cropRect(rect(), 0, 600, 1)).toBeNull();
    expect(cropRect(rect(), 800, 600, 0)).toBeNull();
  });
});

describe('selectImages', () => {
  const image = (index: number): NoteImage => ({ index, url: `https://example.test/${index}.jpg` });

  it('sorts by index and takes the first maxImages entries', () => {
    const images = [image(3), image(1), image(2), image(0)];
    expect(selectImages(images, 2).map((item) => item.index)).toEqual([0, 1]);
  });

  it('returns every image when maxImages exceeds the count', () => {
    expect(selectImages([image(1), image(0)], 9).map((item) => item.index)).toEqual([0, 1]);
  });

  it('does not mutate the input array', () => {
    const images = [image(2), image(0), image(1)];
    selectImages(images, 2);
    expect(images.map((item) => item.index)).toEqual([2, 0, 1]);
  });

  it('returns an empty array for non-positive limits', () => {
    expect(selectImages([image(0)], 0)).toEqual([]);
    expect(selectImages([image(0)], -1)).toEqual([]);
    expect(selectImages([image(0)], Number.NaN)).toEqual([]);
  });

  it('returns an empty array for an empty note', () => {
    expect(selectImages([], 9)).toEqual([]);
  });
});
