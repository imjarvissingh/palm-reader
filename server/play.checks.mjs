import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createVerifier, inspectSubscription, playClient } from './play.mjs';

const item = { productId: 'lunara_plus', offerDetails: { basePlanId: 'india-monthly' },
  autoRenewingPlan: { autoRenewEnabled: true }, expiryTime: '2090-01-01T00:00:00Z' };
const active = { subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  regionCode: 'IN', lineItems: [item] };
const token = 'abc-test-token.1234';
const now = Date.parse('2026-12-14T12:00:00Z');

test('renewal, cancellation before expiry and grace remain eligible', () => {
  for (const [state, renewal] of [['ACTIVE','renewing'],['CANCELED','ending'],['IN_GRACE_PERIOD','grace']]) {
    assert.equal(inspectSubscription({ ...active, subscriptionState: 'SUBSCRIPTION_STATE_' + state }, now).renewal, renewal);
  }
  assert.ok(inspectSubscription({ ...active, testPurchase: {} }, now, true));
});
test('pending, paused, expired, held, unknown and out-of-region purchases stay locked', () => {
  for (const state of ['PENDING','ON_HOLD','EXPIRED','PAUSED','OTHER']) {
    assert.equal(inspectSubscription({ ...active, subscriptionState: 'SUBSCRIPTION_STATE_' + state }, now), null);
  }
  for (const patch of [{ regionCode:'US' },{ testPurchase:{} },{ acknowledgementState: undefined },{ lineItems:[] }])
    assert.equal(inspectSubscription({ ...active, ...patch }, now), null);
  for (const patch of [{ expiryTime:new Date(now).toISOString() },{ expiryTime:'bad' },{ productId:'other' },
    { autoRenewingPlan:undefined },{ offerDetails:{ basePlanId:'other' } },{ offerDetails:{ ...item.offerDetails,offerId:'trial' } }])
    assert.equal(inspectSubscription({ ...active, lineItems:[{ ...item, ...patch }] }, now), null);
});
const { privateKey } = generateKeyPairSync('rsa', { modulusLength:2048 });
function fake(owned, ackStatus = 204) {
  const calls = [];
  const verify = playClient({ email:'test@example.invalid', privateKey, packageName:'com.example.synthetic',
    request: async (url, opts) => {
      calls.push([url, opts.method]);
      if (url.endsWith('/token')) return Response.json({ access_token:'synthetic', expires_in:3600 });
      if (url.endsWith(':acknowledge')) return new Response(null, { status:ackStatus });
      return Response.json(owned);
    } });
  return { calls, verify };
}
test('duplicates coalesce, acknowledged orders are never acknowledged again', async () => {
  const a = fake(active);
  const [x,y] = await Promise.all([a.verify(token),a.verify(token)]);
  assert.deepEqual(x,y);
  assert.equal(x.active,true);
  assert.equal(a.calls.length,3);
  assert.match(a.calls[1][0],/subscriptionsv2\/tokens\//);
  assert.equal(a.calls[2][1],'POST');
  const b = fake({ ...active, acknowledgementState:'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' });
  await b.verify(token);
  assert.equal(b.calls.length,2);
  await assert.rejects(fake(active,500).verify(token));
});
test('HTTP verifier rejects extra fields, oversized requests and leaks no tokens on errors', async (t) => {
  const server = createVerifier(async () => { throw new Error(token); });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  for (const [body, code] of [[{ token, photo:'no' },400],[{},400],[{ token:'x'.repeat(5000) },413],[{ token },503]]) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/play/verify',
      { method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body) });
    assert.equal(r.status,code);
    assert.equal(await r.text(),'{}');
  }
});
