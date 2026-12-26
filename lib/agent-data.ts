import type { AgentInputContent, AgentRequest, AgentResponseView } from '@fal-ai/client';
import type { Snapshot } from './types';

export function buildRequest(body: { prompt?: unknown; images?: unknown; ratio?: unknown }, conversation?: string): AgentRequest {
  if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 8000) throw new Error('Please enter a prompt between 1 and 8,000 characters.');
  const ratio = typeof body.ratio === 'string' && ['1:1', '4:3', '3:4', '16:9'].includes(body.ratio) ? body.ratio : '1:1';
  const content: AgentInputContent[] = [{ type: 'input_text', text: `Create or edit still images only. Do not generate audio or music. Requested aspect ratio: ${ratio}. User request: ${body.prompt}` }];
  if (body.images !== undefined && (!Array.isArray(body.images) || body.images.length > 3)) throw new Error('Attach up to 3 images.');
  for (const url of (body.images as unknown[] | undefined) ?? []) {
    if (typeof url !== 'string' || url.length > 4000 || !url.startsWith('https://')) throw new Error('Reference images need a public HTTPS URL.');
    try { const parsed = new URL(url); if (!parsed.hostname || parsed.username || parsed.password) throw new Error(); } catch { throw new Error('Reference images need a public HTTPS URL.'); }
    content.push({ type: 'input_image', image_url: url });
  }
  return { input: [{ role: 'user', content }], ...(conversation ? { conversation } : {}), fal: { on_ambiguity: 'ask' } };
}

export function responseData(response: AgentResponseView, token: string): Snapshot {
  return {
    id: response.id, token, conversation: response.fal.conversation_id,
    status: response.status, phase: response.fal.phase, text: response.output_text,
    media: response.artifacts.flatMap(a => (a.files ?? []).filter(f => /^https:\/\//.test(f.url) && /^(image|video)\//.test(f.mime_type)).slice(0, 1).map(f => ({ id: a.id, url: f.url, type: f.mime_type.startsWith('video/') ? 'video' as const : 'image' as const, mime: f.mime_type }))),
    pending: response.pending_inputs.filter(p => p.status === 'pending'),
    activities: (response.fal.activities ?? []).map(a => ({ label: a.label, status: a.status })),
    error: response.error?.message, cost: response.usage?.cost?.settled,
  };
}
