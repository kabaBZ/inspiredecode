import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from './base64';

describe('bytesToBase64', () => {
  it('encodes empty input', () => {
    expect(bytesToBase64(new Uint8Array([]))).toBe('');
  });

  it('encodes a known byte sequence', () => {
    expect(bytesToBase64(new Uint8Array([0x00, 0xff, 0x10]))).toBe('AP8Q');
    expect(bytesToBase64(new Uint8Array([0x48, 0x69]))).toBe('SGk=');
  });

  it('encodes input larger than the internal chunk size', () => {
    const bytes = new Uint8Array(100_000).fill(0x41);
    const encoded = bytesToBase64(bytes);
    expect(encoded).toBe(btoa('A'.repeat(bytes.length)));
  });
});
