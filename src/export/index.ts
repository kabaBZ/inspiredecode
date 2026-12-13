import type { Blueprint, CapturedImage, NoteSample } from '../shared';

export interface ExportBundle {
  note: NoteSample;
  images: CapturedImage[];
  blueprint: Blueprint;
  markdown: string;
  agentInstructions: string;
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  throw new Error('NotImplemented: pickDirectory');
}

export async function exportBundle(
  bundle: ExportBundle,
  dir: FileSystemDirectoryHandle,
): Promise<void> {
  throw new Error('NotImplemented: exportBundle');
}

export async function copyMarkdown(markdown: string): Promise<void> {
  throw new Error('NotImplemented: copyMarkdown');
}
