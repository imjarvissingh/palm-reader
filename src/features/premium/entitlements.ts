import type { IndiaBridge } from '@/lib/india';

export type Access = { status: 'preview' | 'checking' | 'none' | 'unavailable' | 'cancelled' | 'pending' } |
  { status: 'active'; renewal: 'renewing' | 'ending' | 'grace'; expiresAt: number };

export function verifierUrl(value: string | undefined) {
  if (!value || !/^https:\/\/[a-z\d.-]+\/play\/verify$/i.test(value)) return null;
  return value;
}

export function readAccess(body: unknown, now = Date.now()): Access {
  if (typeof body !== 'object' || !body) return { status: 'unavailable' };
  const { active, expiresAt, renewal } = body as Record<string, unknown>;
  if (active === false) return { status: 'none' };
  if (active !== true || typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= now ||
      (renewal !== 'renewing' && renewal !== 'ending' && renewal !== 'grace')) return { status: 'unavailable' };
  return { status: 'active', renewal, expiresAt };
}

// Never persist the token or read access from device settings.
export async function checkPlay(bridge: IndiaBridge, endpoint: string, action: 'buy' | 'restore', request = fetch): Promise<Access> {
  if (!verifierUrl(endpoint)) return { status: 'unavailable' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await bridge.store(action);
    const order = res.state === 'owned' ? await bridge.store('restore') : res;
    if (order.state === 'pending' || order.state === 'cancelled' || order.state === 'none') return { status: order.state };
    if (order.state !== 'verify' || !order.value) return { status: 'unavailable' };
    timer = setTimeout(() => controller.abort(), 20000);
    const reply = await request(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: order.value }),
      signal: controller.signal, redirect: 'error', credentials: 'omit',
    });
    return reply.ok ? readAccess(await reply.json()) : { status: 'unavailable' };
  } catch { return { status: 'unavailable' }; }
  finally { if (timer) clearTimeout(timer); }
}
