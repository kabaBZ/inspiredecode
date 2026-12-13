import { describe, expect, it } from 'vitest';
import {
  BLUEPRINT_VERSION,
  DEFAULT_OPTIONS,
  HISTORY_LIMIT,
  MESSAGE_SOURCE,
} from './constants';

describe('shared constants', () => {
  it('exposes the MAIN world message source', () => {
    expect(MESSAGE_SOURCE).toBe('inspiredecode:main');
  });

  it('uses the default decode options', () => {
    expect(DEFAULT_OPTIONS).toEqual({ maxImages: 9, longEdge: 1024, jpegQuality: 0.8 });
  });

  it('caps history at 50 entries', () => {
    expect(HISTORY_LIMIT).toBe(50);
  });

  it('pins the blueprint version', () => {
    expect(BLUEPRINT_VERSION).toBe('1.0');
  });
});
