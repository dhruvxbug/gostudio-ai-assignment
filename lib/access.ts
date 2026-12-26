import { createHmac, timingSafeEqual } from 'node:crypto';

export function taskAccess(secret: string) {
  const signature = (session: string, payload: string) => createHmac('sha256', secret).update(`${session}:${payload}`).digest('hex');
  return {
    sign(session: string, id: string, conversation: string) {
      const payload = Buffer.from(JSON.stringify({ id, conversation })).toString('base64url');
      return `${payload}.${signature(session, payload)}`;
    },
    verify(session: string, token: unknown): { id: string; conversation: string } {
      if (typeof token !== 'string' || token.length > 4000) throw new Error('Invalid task access token.');
      const parts = token.split('.');
      if (parts.length !== 2) throw new Error('Invalid task access token.');
      const [payload, mac] = parts;
      const expected = signature(session, payload);
      if (mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) throw new Error('This task belongs to a different session.');
      return JSON.parse(Buffer.from(payload, 'base64url').toString());
    },
  };
}
