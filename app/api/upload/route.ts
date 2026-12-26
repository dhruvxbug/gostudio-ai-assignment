import { client, guard, failure } from '@/lib/server';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    await guard(request, true);
    if (Number(request.headers.get('content-length') || 0) > 6 * 1024 * 1024) throw new Error('Image must be smaller than 5 MB.');
    const file = (await request.formData()).get('file');
    if (!(file instanceof File) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a JPG, PNG, or WebP image smaller than 5 MB.');
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const valid = (bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) || (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP');
    if (!valid) throw new Error('The file is not a supported image.');
    return Response.json({ url: await client.storage.upload(file) });
  } catch (error) { return failure(error); }
}
