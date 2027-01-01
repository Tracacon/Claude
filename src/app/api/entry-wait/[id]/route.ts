import { getCloudflareContext } from '@opennextjs/cloudflare';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import type { RateLimiter } from '@/lib/rate-limit';

const headers = {
  'Cache-Control': 'private, no-store',
  'Vary': 'Cookie',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
};
const schema = z.strictObject({
  rehearsal: z.boolean(),
  source: z.enum(['desk', 'entry']),
  code: z.string().regex(/^[A-F0-9]{24}$/).nullable(),
});
const maxBody = 256;

// Keep private codes in the request body, never in URLs or shared caches.
// Cap streamed bodies even if there is no Content-Length (or it is incorrect).
async function readBody(request: Request) {
  const size = request.headers.get('content-length');
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > maxBody)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBody);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > maxBody) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
    return schema.safeParse(JSON.parse(new TextDecoder().decode(bytes.subarray(0, length))));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

// Read-only POST intentionally bypasses the shared anonymous *write* budget.
// Separate IP flood bucket (4,000/minute) handles many visitors on a shared Wi-Fi.
export async function POST(request: Request, { params }: RouteContext<'/api/entry-wait/[id]'>) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: 'invalid' }, { status: 400, headers });

  const ip = request.headers.get('cf-connecting-ip');
  const cf = (() => { try { return getCloudflareContext(); } catch { return null; } })();
  const limiter = (cf?.env as { RL_IP_FLOOD?: RateLimiter } | undefined)?.RL_IP_FLOOD;
  if (limiter && ip && !(await limiter.limit({ key: `entry-wait-read:${ip}` }).catch(() => ({ success: true }))).success) {
    return Response.json({ error: 'unavailable' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return Response.json({ error: 'invalid' }, { status: 400, headers });
  }
  const parsed = await readBody(request);
  if (!parsed?.success) return Response.json({ error: 'invalid' }, { status: 400, headers });

  // Use the ordinary cookie/session client, not the service role. The same RPC
  // checks ownership, private code, event and rehearsal mode; action cannot be supplied by callers.
  try {
    const { data, error } = await (await createClient()).rpc('entry_wait_status', {
      p_event: id,
      p_rehearsal: parsed.data.rehearsal,
      p_source: parsed.data.source,
      p_code: parsed.data.code,
      p_action: 'read',
    });
    return Response.json(error || !data ? { error: 'unavailable' } : data, { status: error || !data ? 503 : 200, headers });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers });
  }
}
