import type { Blueprint, CaptureResult, ChatMessage, EndpointConfig } from '../shared';

export function buildMessages(capture: CaptureResult): ChatMessage[] {
  throw new Error('NotImplemented: buildMessages');
}

export function parseBlueprint(raw: unknown): Blueprint {
  throw new Error('NotImplemented: parseBlueprint');
}

export function renderMarkdown(blueprint: Blueprint): string {
  throw new Error('NotImplemented: renderMarkdown');
}

export function buildAgentInstructions(blueprint: Blueprint): string {
  throw new Error('NotImplemented: buildAgentInstructions');
}

export function sanitizeFilename(name: string): string {
  throw new Error('NotImplemented: sanitizeFilename');
}

export async function decodeCapture(
  config: EndpointConfig,
  capture: CaptureResult,
): Promise<Blueprint> {
  throw new Error('NotImplemented: decodeCapture');
}
