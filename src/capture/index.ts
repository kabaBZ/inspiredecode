import type { CapturedImage, ImageOptions, NoteSample } from '../shared';

export interface CaptureImagesInput {
  tabId: number;
  note: NoteSample;
  options: ImageOptions;
}

export async function captureImages(input: CaptureImagesInput): Promise<CapturedImage[]> {
  throw new Error('NotImplemented: captureImages');
}
