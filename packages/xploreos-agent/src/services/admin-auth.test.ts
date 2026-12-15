import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminPathNeedsAuth,
  createPinAttemptGuard,
  createSessionToken,
  evaluateAdminCors,
  evaluateKidCors,
  validateNewParentPin,
  verifySessionToken,
} from './admin-auth.js';

test('the default Parent PIN cannot be saved', () => {
  assert.equal(validateNewParentPin('1234').ok, false);
  assert.equal(validateNewParentPin('12').ok, false);
  assert.equal(validateNewParentPin('abcd').ok, false);
  const ok = validateNewParentPin('4821');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.pin, '4821');
});

test('session tokens expire and reject tampering', () => {
  const secret = 'test-secret-test-secret-test-secret';
  const now = 1_700_000_000_000;
  const token = createSessionToken(secret, 60_000, now);
  assert.equal(verifySessionToken(token, secret, now + 1000), true);
  assert.equal(verifySessionToken(token, secret, now + 120_000), false);
  assert.equal(verifySessionToken(token, 'other-secret-other-secret-other', now + 1000), false);
  assert.equal(verifySessionToken(`${token}x`, secret, now + 1000), false);
});

test('admin CORS allows the dashboard host and blocks other sites', () => {
  assert.equal(
    evaluateAdminCors({ origin: undefined, hostHeader: 'xploreos.local:8443', allowedOrigins: [] }).allow,
    true
  );
  assert.equal(
    evaluateAdminCors({
      origin: 'https://xploreos.local:8443',
      hostHeader: 'xploreos.local:8443',
      allowedOrigins: [],
    }).reason,
    'same-host'
  );
  assert.equal(
    evaluateAdminCors({
      origin: 'https://evil.example',
      hostHeader: 'xploreos.local:8443',
      allowedOrigins: [],
    }).allow,
    false
  );
  assert.equal(
    evaluateAdminCors({
      origin: 'https://parents.example',
      hostHeader: 'xploreos.local:8443',
      allowedOrigins: ['https://parents.example'],
    }).reason,
    'allow-list'
  );
});

test('kid CORS does not reflect arbitrary websites', () => {
  assert.equal(evaluateKidCors(undefined), true);
  assert.equal(evaluateKidCors('http://127.0.0.1:5173'), true);
  assert.equal(evaluateKidCors('https://evil.example'), false);
});

test('admin API and MCP require a session, login does not', () => {
  assert.equal(adminPathNeedsAuth('/api/admin/overview', 'GET'), true);
  assert.equal(adminPathNeedsAuth('/mcp', 'POST'), true);
  assert.equal(adminPathNeedsAuth('/api/admin/session', 'POST'), false);
  assert.equal(adminPathNeedsAuth('/api/admin/pin/first-run', 'POST'), false);
  assert.equal(adminPathNeedsAuth('/', 'GET'), false);
});

test('PIN attempts lock out after repeated failures', () => {
  const guard = createPinAttemptGuard(3, 60_000);
  const now = 1_000;
  assert.equal(guard.check(now).ok, true);
  guard.fail(now);
  guard.fail(now);
  guard.fail(now);
  const locked = guard.check(now + 1);
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.ok(locked.retryAfterMs > 0);
  assert.equal(guard.check(now + 61_000).ok, true);
});
