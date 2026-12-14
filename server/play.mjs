// Node 22+. Run behind TLS. No palm data, app accounts, database or third-party billing SDK.
import { createSign } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const product = 'lunara_plus';
const plan = 'india-monthly';
const allowed = new Set(['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_CANCELED', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD']);
const audience = 'https://oauth2.googleapis.com/token';
const encoded = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const validToken = token => typeof token === 'string' && /^[a-zA-Z0-9_.~-]{10,4096}$/.test(token) && !token.includes('..');

export function inspectSubscription(payload, now, allowTest = false) {
  if (!allowed.has(payload?.subscriptionState) || payload.regionCode !== 'IN' ||
      (payload.testPurchase != null && !allowTest) || !Array.isArray(payload.lineItems)) return null;
  const item = payload.lineItems.find(x => x?.productId === product && x.offerDetails?.basePlanId === plan &&
    !x.offerDetails.offerId && x.autoRenewingPlan && Date.parse(x.expiryTime) > now);
  if (!item) return null;
  const ack = payload.acknowledgementState;
  if (!['ACKNOWLEDGEMENT_STATE_PENDING', 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'].includes(ack)) return null;
  return {
    expiresAt: Date.parse(item.expiryTime),
    renewal: payload.subscriptionState === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' ? 'grace'
      : payload.subscriptionState === 'SUBSCRIPTION_STATE_CANCELED' || !item.autoRenewingPlan.autoRenewEnabled ? 'ending' : 'renewing',
    needsAck: ack === 'ACKNOWLEDGEMENT_STATE_PENDING',
  };
}

export function playClient({ email, privateKey, packageName, allowTest = false, request = fetch }) {
  if (!email || !privateKey || !/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName || '')) {
    throw new Error('Missing Play service configuration');
  }
  let bearer, validUntil = 0, authorizing;
  const call = (url, opts) => request(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(5500) });
  async function grant() {
    const iat = Math.floor(Date.now() / 1000);
    const data = encoded({ alg: 'RS256', typ: 'JWT' }) + '.' + encoded({ iss: email, aud: audience,
      scope: 'https://www.googleapis.com/auth/androidpublisher', iat, exp: iat + 3600 });
    const signature = createSign('RSA-SHA256').update(data).sign(privateKey, 'base64url');
    const res = await call(audience, { method: 'POST', body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: data + '.' + signature,
    }) });
    if (!res.ok) throw new Error('Play authentication unavailable');
    const body = await res.json();
    if (!body.access_token) throw new Error('No access token');
    bearer = body.access_token;
    validUntil = (iat + Math.min(Number(body.expires_in) || 0, 3600) - 90) * 1000;
  }

  const base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + packageName + '/purchases/';
  const inFlight = new Map();
  async function verify(token) {
    if (Date.now() >= validUntil) {
      authorizing ??= grant().finally(() => { authorizing = undefined; });
      await authorizing;
    }
    const headers = { authorization: 'Bearer ' + bearer, 'content-type': 'application/json' };
    const read = await call(base + 'subscriptionsv2/tokens/' + encodeURIComponent(token), { headers });
    if ([404, 410].includes(read.status)) return { active: false };
    if (!read.ok) throw new Error('Verification unavailable');
    const sub = inspectSubscription(await read.json(), Date.now(), allowTest);
    if (!sub) return { active: false };
    if (sub.needsAck) {
      const ack = await call(base + 'subscriptions/' + product + '/tokens/' + encodeURIComponent(token) + ':acknowledge',
        { method: 'POST', body: '{}', headers });
      if (!ack.ok) throw new Error('Acknowledgement not confirmed');
    }
    return { active: true, expiresAt: sub.expiresAt, renewal: sub.renewal };
  }
  return token => {
    if (!validToken(token)) throw new Error('Invalid purchase');
    if (!inFlight.has(token)) inFlight.set(token, verify(token).finally(() => inFlight.delete(token)));
    return inFlight.get(token);
  };
}

export function createVerifier(verify) {
  let jobs = 0, minute = 0, hits = 0;
  return createServer({ requestTimeout: 10000, headersTimeout: 7000 }, async (req, res) => {
    const send = (code, data = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'POST' || req.url !== '/play/verify') return send(404);
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415);
    const windowId = Math.floor(Date.now() / 60000);
    if (windowId !== minute) { minute = windowId; hits = 0; }
    if (jobs >= 24 || ++hits > 240) return send(429);
    let token;
    try {
      let body = '';
      for await (const part of req) {
        if (body.length + part.length > 4608) return send(413);
        body += part;
      }
      const parsed = JSON.parse(body);
      if (!validToken(parsed?.token) || Object.keys(parsed).length !== 1) return send(400);
      token = parsed.token;
    } catch { return send(400); }
    if (jobs >= 24) return send(429);
    jobs++;
    try { send(200, await verify(token)); }
    catch { send(503); }
    finally { jobs--; }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const verify = playClient({ email: env.PLAY_SERVICE_EMAIL, packageName: env.PLAY_PACKAGE,
    privateKey: env.PLAY_PRIVATE_KEY?.replace(/\\n/g, '\n'), allowTest: env.PLAY_ALLOW_TEST === '1' });
  createVerifier(verify).listen(Number(env.PORT ?? 8787), '127.0.0.1');
}
