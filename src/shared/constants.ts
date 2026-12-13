import type { ImageOptions } from './domain';

export const MESSAGE_SOURCE = 'inspiredecode:main';
export const DEFAULT_OPTIONS: ImageOptions = { maxImages: 9, longEdge: 1024, jpegQuality: 0.8 };
export const HISTORY_LIMIT = 50;
export const BLUEPRINT_VERSION = '1.0' as const;
