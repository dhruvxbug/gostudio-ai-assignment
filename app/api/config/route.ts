import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
export async function GET() {
  const jar = await cookies();
  if (!jar.get('studio-session')) jar.set('studio-session', randomUUID(), { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 90 });
  return Response.json({ connected: Boolean(process.env.FAL_KEY), accessRequired: Boolean(process.env.STUDIO_ACCESS_CODE) }, { headers: { 'Cache-Control': 'no-store' } });
}
