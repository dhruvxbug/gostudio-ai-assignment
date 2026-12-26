import 'server-only';
import { createFalClient, type AgentResponseView } from '@fal-ai/client';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Snapshot } from './types';
import { taskAccess } from './access';
import { responseData } from './agent-data';

const secret = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
export const { sign, verify } = taskAccess(secret);
export const client = createFalClient({ credentials: () => process.env.FAL_KEY || '' });
const buckets = new Map<string, { at: number; count: number }>();
export async function guard(request: Request, limited = false) {
  if (!process.env.FAL_KEY) throw new Error('Live generation is not connected. Add FAL_KEY to .env.local and restart the server.');
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) throw new Error('Cross-origin request rejected.');
  if (process.env.STUDIO_ACCESS_CODE && request.headers.get('x-studio-access') !== process.env.STUDIO_ACCESS_CODE) throw new Error('Enter the studio access code in Connection settings.');
  const session = (await cookies()).get('studio-session')?.value;
  if (!session) throw new Error('Session expired. Refresh the page and try again.');
  if (limited) {
    const now = Date.now();
    if (buckets.size > 10000) for (const [key, value] of buckets) if (now - value.at > 60000) buckets.delete(key);
    const bucket = buckets.get(session);
    if (bucket && now - bucket.at < 60000) { if (++bucket.count > 10) throw new Error('Please wait a minute before starting more requests.'); }
    else buckets.set(session, { at: now, count: 1 });
  }
  return session;
}
export function snapshot(response: AgentResponseView, session: string): Snapshot {
  return responseData(response, sign(session, response.id, response.fal.conversation_id));
}
export function failure(error: unknown) {
  console.error('[studio]', error instanceof Error ? error.name : 'Request failed');
  return Response.json({ error: error instanceof Error ? error.message : 'Something went wrong. Please try again.' }, { status: 400 });
}
