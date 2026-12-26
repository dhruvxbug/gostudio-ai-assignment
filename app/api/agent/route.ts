import { client, guard, verify, snapshot, failure } from '@/lib/server';
import type { AgentAnswer } from '@fal-ai/client';
import { buildRequest } from '@/lib/agent-data';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = await guard(request, true);
    if (Number(request.headers.get('content-length') || 0) > 20000) throw new Error('Request is too large.');
    const raw = await request.text();
    if (raw.length > 20000) throw new Error('Request is too large.');
    const body = JSON.parse(raw);
    if (typeof body.requestId !== 'string' || !/^[a-zA-Z0-9-]{10,100}$/.test(body.requestId)) throw new Error('A valid request ID is required.');
    if (body.action === 'answer' || body.action === 'cancel') {
      const task = verify(session, body.token);
      if (body.action === 'cancel') return Response.json(snapshot(await client.agent.responses.cancel(task.id), session));
      if (typeof body.inputId !== 'string') throw new Error('Missing input request.');
      await client.agent.responses.answer(task.id, { input_request_id: body.inputId, answer: body.answer as AgentAnswer }, { idempotencyKey: body.requestId });
      return Response.json(snapshot(await client.agent.responses.retrieve(task.id), session));
    }
    const previous = body.token ? verify(session, body.token) : null;
    const response = await client.agent.responses.create(buildRequest(body, previous?.conversation), { idempotencyKey: body.requestId });
    return Response.json(snapshot(response, session));
  } catch (error) { return failure(error); }
}
export async function GET(request: Request) {
  try {
    const session = await guard(request);
    const task = verify(session, request.headers.get('x-task-token'));
    return Response.json(snapshot(await client.agent.responses.retrieve(task.id), session), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
