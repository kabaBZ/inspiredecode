import type { ChatMessage, EndpointConfig, ProbeResult } from '../shared';

export async function probeEndpoint(config: EndpointConfig): Promise<ProbeResult> {
  throw new Error('NotImplemented: probeEndpoint');
}

export async function requestJson(
  config: EndpointConfig,
  messages: ChatMessage[],
): Promise<unknown> {
  throw new Error('NotImplemented: requestJson');
}
