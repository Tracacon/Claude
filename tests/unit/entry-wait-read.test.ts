import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/entry-wait/[id]/route';

const { rpc, createClient, limit, anonWrite, userWrite } = vi.hoisted(() => ({
  rpc: vi.fn(), createClient: vi.fn(), limit: vi.fn(), anonWrite: vi.fn(), userWrite: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient }));
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => ({ env: {
  RL_IP_FLOOD: { limit }, RL_ANON_WRITE: { limit: anonWrite }, RL_USER_WRITE: { limit: userWrite },
} }) }));

const event = 'c770cd6b-d38a-4269-ab29-d157e2c71f03';
const context = { params: Promise.resolve({ id: event }) };
const ip = '192.0.2.1';
const code = (i: number) => i.toString(16).padStart(24, '0').toUpperCase();
const body = (n: number) => ({ rehearsal: false, source: 'entry', code: code(n) });
const request = (data: unknown, type = 'application/json') => new Request(`https://app.example.test/api/entry-wait/${event}`, {
  method: 'POST', headers: { 'Content-Type': type, 'cf-connecting-ip': ip }, body: JSON.stringify(data),
});

beforeEach(() => {
  rpc.mockReset().mockImplementation(async (_name: string, args: { p_code: string }) => ({
    data: { status: 'waiting', scanCode: args.p_code }, error: null,
  }));
  createClient.mockReset().mockResolvedValue({ rpc });
  limit.mockReset().mockResolvedValue({ success: true });
  anonWrite.mockReset().mockResolvedValue({ success: false });
  userWrite.mockReset().mockResolvedValue({ success: false });
});

it('500 distinct guests on one Wi-Fi polling five times per minute stay within the 4,000/minute read bucket, no shared write quota or response cache', async () => {
  let total = 0;
  limit.mockImplementation(async ({ key }) => {
    expect(key).toBe(`entry-wait-read:${ip}`);
    return { success: ++total <= 4000 };
  });
  for (let poll = 0; poll < 5; poll++) {
    const replies = await Promise.all(Array.from({ length: 500 }, (_, i) => POST(request(body(i)), context)));
    expect(replies.every(r => r.status === 200 && r.headers.get('Cache-Control') === 'private, no-store' && r.headers.get('Vary') === 'Cookie')).toBe(true);
    const results = await Promise.all(replies.map(r => r.json()));
    expect(results.map(r => r.scanCode)).toEqual(Array.from({ length: 500 }, (_, i) => code(i)));
  }
  expect(total).toBe(2500);
  expect(rpc).toHaveBeenCalledTimes(2500);
  expect(anonWrite).not.toHaveBeenCalled();
  expect(userWrite).not.toHaveBeenCalled();
});

it('forwards only the requested event, rehearsal, lane and private code to the ordinary session RPC as a fixed read', async () => {
  const r = await POST(request({ rehearsal: true, source: 'desk', code: null }), context);
  expect(r.status).toBe(200);
  expect(rpc).toHaveBeenCalledExactlyOnceWith('entry_wait_status', { p_event: event, p_rehearsal: true, p_source: 'desk', p_code: null, p_action: 'read' });
  expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(r.headers.get('X-Robots-Tag')).toBe('noindex');
});

it('rejects injection of mutation, event or owner; malformed, excessive or non-JSON payloads do not touch the database', async () => {
  const malicious = [
    { ...body(1), action: 'bind' }, { ...body(1), p_action: 'mute' }, { ...body(1), p_event: event },
    { ...body(1), owner: 'other' }, { ...body(1), code: 'not-private-code' },
    { ...body(1), source: 'all' }, { ...body(1), rehearsal: 1 }, { ...body(1), code: 'X'.repeat(1000) },
  ];
  for (const payload of malicious) expect((await POST(request(payload), context)).status).toBe(400);
  expect((await POST(request(body(1), 'text/plain'), context)).status).toBe(400);
  expect((await POST(request(body(1)), { params: Promise.resolve({ id: 'invalid' }) })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it('never returns another claim when the session-scoped RPC denies access; the database role/ownership rules remain authoritative', async () => {
  rpc.mockResolvedValue({ error: null, data: { error: 'invalid' } });
  const denied = await POST(request(body(7)), context);
  expect(await denied.json()).toEqual({ error: 'invalid' });
  expect(denied.headers.get('Cache-Control')).toBe('private, no-store');
  expect(rpc).toHaveBeenCalledExactlyOnceWith('entry_wait_status', {
    p_event: event, p_rehearsal: false, p_source: 'entry', p_code: code(7), p_action: 'read',
  });
});

it('exhausted read limit returns retryable 429 without hitting the database; DB/transport errors are status 503, not lost-claim invalidation', async () => {
  limit.mockResolvedValueOnce({ success: false });
  const r = await POST(request(body(1)), context);
  expect(r.status).toBe(429);
  expect(r.headers.get('Retry-After')).toBe('60');
  expect(await r.json()).toEqual({ error: 'unavailable' });
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ error: { message: 'do not disclose internals' }, data: null });
  const dbFailure = await POST(request(body(1)), context);
  expect(dbFailure.status).toBe(503);
  expect(await dbFailure.json()).toEqual({ error: 'unavailable' });
  rpc.mockRejectedValueOnce(new Error('network'));
  expect((await POST(request(body(1)), context)).status).toBe(503);
});
