import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFalClient, type AgentResponse } from '@fal-ai/client';
import { buildRequest, responseData } from '../lib/agent-data';
import { taskAccess } from '../lib/access';

function response(overrides: Partial<AgentResponse> = {}): AgentResponse {
  return {
    id: 'resp-123', status: 'completed', error: null, usage: { cost: { currency: 'USD', settled: 0.03 } },
    output: [
      { id: 'msg-1', type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'Your image is ready.', annotations: [] }] },
      { id: 'art-1', type: 'fal.artifact', kind: 'media', media_type: 'image', revision: 1, files: [{ role: 'output', url: 'https://media.fal.media/result.png', mime_type: 'image/png' }] },
    ],
    fal: { conversation_id: 'conv-1', phase: 'finished', sequence_number: 3, pending_input_ids: [], final_artifact_ids: ['art-1'] },
    ...overrides,
  };
}

test('generation sends references, ratio, ambiguity handling, and the same retry key through the real SDK', async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = createFalClient({ credentials: 'fixture-key', fetch: async (url, init) => {
    requests.push({ url: String(url), init });
    return Response.json(response());
  } });
  const request = buildRequest({ prompt: 'A blue mug', images: ['https://example.com/mug.png'], ratio: '4:3' }, 'conv-existing');
  const result = await client.agent.responses.create(request, { idempotencyKey: 'saved-request-key' });
  const payload = JSON.parse(String(requests[0].init?.body));
  assert.equal(payload.conversation, 'conv-existing');
  assert.equal(payload.background, true);
  assert.equal(payload.input[0].content[1].image_url, 'https://example.com/mug.png');
  assert.match(payload.input[0].content[0].text, /4:3/);
  assert.equal(payload.fal.on_ambiguity, 'ask');
  assert.equal(new Headers(requests[0].init?.headers).get('Idempotency-Key'), 'saved-request-key');
  assert.match(requests[0].url, /agent-v2\/sdk\/responses$/);
  const data = responseData(result, 'signed-token');
  assert.equal(data.text, 'Your image is ready.');
  assert.equal(data.media[0].url, 'https://media.fal.media/result.png');
  assert.equal(data.cost, 0.03);
  assert.equal(data.token, 'signed-token');
});

test('invalid prompts and unsupported references are rejected before a paid request', () => {
  for (const prompt of ['', '   ', undefined, 'a'.repeat(8001)]) assert.throws(() => buildRequest({ prompt }));
  assert.throws(() => buildRequest({ prompt: 'Test', images: Array(4).fill('https://example.com/a.jpg') }));
  assert.throws(() => buildRequest({ prompt: 'Test', images: ['file:///private/image.jpg'] }));
  assert.throws(() => buildRequest({ prompt: 'Test', images: ['https://'] }));
  assert.throws(() => buildRequest({ prompt: 'Test', images: 'https://example.com/a.jpg' }));
  assert.match(JSON.stringify(buildRequest({ prompt: 'Test', ratio: 'invalid' })), /1:1/);
});

test('pending questions survive normalization and approval resumes the existing response', async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  const pending = response({ status: 'in_progress', output: [{ id: 'question-1', type: 'fal.input_request', status: 'pending', kind: 'approval', prompt: 'Generate the image?', target: { item_id: 'plan-1', revision: 1 }, accepted_answers: ['approve', 'reject'] }], fal: { conversation_id: 'conv-1', phase: 'waiting_for_input', sequence_number: 2, pending_input_ids: ['question-1'], final_artifact_ids: [] } });
  const client = createFalClient({ credentials: 'fixture-key', fetch: async (url, init) => { requests.push({ url: String(url), init }); return Response.json(pending); } });
  const result = await client.agent.responses.retrieve('resp-123');
  assert.equal(responseData(result, 'token').pending[0].kind, 'approval');
  await client.agent.responses.answer('resp-123', { input_request_id: 'question-1', answer: { kind: 'approval', decision: 'approve' } }, { idempotencyKey: 'answer-key' });
  assert.match(requests[1].url, /responses\/resp-123\/input$/);
  assert.equal(JSON.parse(String(requests[1].init?.body)).input_request_id, 'question-1');
  assert.equal(new Headers(requests[1].init?.headers).get('Idempotency-Key'), 'answer-key');
});

test('cancellation targets the accepted task rather than submitting a replacement', async () => {
  let path = '';
  const client = createFalClient({ credentials: 'fixture-key', fetch: async url => { path = String(url); return Response.json(response({ status: 'cancelled' })); } });
  assert.equal((await client.agent.responses.cancel('resp-123')).status, 'cancelled');
  assert.match(path, /responses\/resp-123\/cancel$/);
});

test('failed responses retain usable media and expose the execution error', async () => {
  const client = createFalClient({ credentials: 'fixture-key', fetch: async () => Response.json(response({ status: 'failed', error: { code: 'generation_failed', message: 'One generation failed.' } })) });
  const data = responseData(await client.agent.responses.retrieve('resp-123'), 'token');
  assert.equal(data.media.length, 1);
  assert.equal(data.error, 'One generation failed.');
});

test('non-image artifacts and unsafe media schemes are not rendered', async () => {
  const fixture = response({ output: [{ id: 'audio-1', type: 'fal.artifact', kind: 'media', media_type: 'audio', revision: 1, files: [{ role: 'output', url: 'https://example.com/audio.wav', mime_type: 'audio/wav' }] }, { id: 'unsafe', type: 'fal.artifact', kind: 'media', revision: 1, files: [{ role: 'output', url: 'javascript:alert(1)', mime_type: 'image/png' }] }], fal: { conversation_id: 'conv-1', phase: 'finished', sequence_number: 1, pending_input_ids: [], final_artifact_ids: [] } });
  const client = createFalClient({ credentials: 'fixture-key', fetch: async () => Response.json(fixture) });
  assert.deepEqual(responseData(await client.agent.responses.retrieve('resp-123'), 'token').media, []);
});

test('task access is scoped to the issuing browser session and persists with a stable secret', () => {
  const access = taskAccess('test-secret');
  const token = access.sign('session-a', 'resp-1', 'conv-1');
  assert.deepEqual(taskAccess('test-secret').verify('session-a', token), { id: 'resp-1', conversation: 'conv-1' });
  assert.throws(() => access.verify('session-b', token));
  assert.throws(() => access.verify('session-a', `${token}.extra`));
  assert.throws(() => access.verify('session-a', null));
});
