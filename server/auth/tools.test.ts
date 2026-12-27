import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
test('tools pairing, isolation, invite, restrictions, expiry, logout, revocation', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tools-site-'));
  const origin = 'http://127.0.0.1:4658',
    tools = 'http://127.0.0.1:4659',
    key = randomBytes(32).toString('hex');
  const command = '/test-only';
  Object.assign(process.env, {
    APP_DATA_ROOT: root,
    APP_URL: origin,
    TOOLS_ORIGIN: tools,
    TOOLS_GATEWAY_KEY: key,
    TOOLS_ENTRY_SHA256: createHash('sha256').update(command).digest('hex'),
  });
  const { initializeAuth } = await import('./auth');
  const { createInvitation } = await import('./invitations');
  const { getAuthDatabase, closeAuthDatabase } = await import('../database/authDatabase');
  const { createApp } = await import('../app');
  await initializeAuth();
  const server = createApp().listen(4658, '127.0.0.1');
  t.after(async () => {
    server.close();
    closeAuthDatabase();
    await rm(root, { recursive: true, force: true });
  });
  const db = getAuthDatabase();
  function client(internal: boolean) {
    const jar = new Map<string, string>();
    const call = async (endpoint: string, body?: object, overrides: Record<string, string> = {}) => {
      const r = await fetch(origin + '/api/' + endpoint, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-demo-csrf': '1',
          Origin: internal ? tools : origin,
          ...(internal ? { 'x-qs-tools': key } : {}),
          cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '),
          ...overrides,
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'manual',
      });
      for (const header of r.headers.getSetCookie()) {
        const [k, v] = header.split(';')[0].split('=');
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
      return r;
    };
    return call;
  }
  const admin = client(false),
    user = client(true),
    other = client(true),
    old = client(false);
  const owner = { email: 'admin@example.test', password: randomBytes(20).toString('hex') };
  const teacher = { email: 'teacher@example.test', password: randomBytes(20).toString('hex') };
  const token = createInvitation({ email: owner.email, displayName: 'test', role: 'owner' }).token;
  assert.equal((await admin('register', { token, name: 'Owner', ...owner })).status, 201);
  assert.equal((await admin('auth/sign-in/email', owner)).status, 200);
  const invite = await admin('admin/invitations', {
    email: teacher.email,
    displayName: 'Teacher',
    expiresInHours: 72,
  });
  assert.equal(invite.status, 201);
  const link = new URL((await invite.json()).invitation.url);
  assert.equal(link.origin, tools);
  assert.equal(
    (await user('register', { token: link.searchParams.get('token'), name: 'Teacher', ...teacher })).status,
    201,
  );
  assert.notEqual((await old('auth/sign-in/email', teacher)).status, 200);
  const teacherId = (await (await admin('admin/devices')).json()).accounts[0].id;
  assert.equal((await admin('admin/devices/access', { id: teacherId, restricted: false })).status, 204);
  assert.equal((await old('auth/sign-in/email', teacher)).status, 200);
  assert.equal((await user('auth/sign-in/email', teacher)).status, 403);
  assert.equal((await user('devices/enter', { command: 'no' })).status, 404);
  assert.equal((await user('devices/enter', { command }, { Origin: origin })).status, 403);
  const { code } = await (await user('devices/enter', { command })).json();
  assert.match(code, /^\d{8}$/);
  assert.equal((await other('devices/claim', {})).status, 404);
  assert.equal((await admin('admin/devices/approve', { name: 'class', code, idle: 15 })).status, 204);
  assert.equal((await user('devices/claim', {})).status, 200);
  assert.equal((await user('devices/claim', {})).status, 404);
  assert.equal((await user('auth/sign-in/email', teacher)).status, 200);
  assert.equal((await user('auth/sign-in/email', teacher)).status, 403);
  assert.equal((await user('account')).status, 200);
  assert.equal((await user('admin/accounts')).status, 403);
  const id = (await (await user('account')).json()).user.id;
  assert.equal(id, (await (await old('account')).json()).user.id);
  assert.equal((await admin('admin/devices/access', { id, restricted: true })).status, 204);
  assert.notEqual((await old('account')).status, 200);
  assert.equal((await user('auth/sign-out', {})).status, 200);
  assert.equal((await user('account')).status, 401);
  assert.equal((await (await user('devices/enter', { command })).json()).ready, true);
  assert.equal((await user('auth/sign-in/email', teacher)).status, 200);
  db.prepare('UPDATE app_device_sessions SET active=0').run();
  assert.equal((await user('account')).status, 403);
  await user('devices/enter', { command });
  assert.equal((await user('auth/sign-in/email', teacher)).status, 200);
  const list = await (await admin('admin/devices')).json();
  assert.equal(list.list.length, 1);
  assert.equal((await admin('admin/devices/revoke', { id: list.list[0].id })).status, 204);
  assert.equal((await user('account')).status, 403);
  const reset = await admin('admin/accounts/' + id + '/password-reset', {});
  assert.equal(reset.status, 200);
  const resetLink = new URL((await reset.json()).resetUrl);
  assert.equal(resetLink.origin, tools);
  const resetInput = { token: resetLink.searchParams.get('token'), newPassword: randomBytes(24).toString('hex') };
  assert.equal((await other('auth/reset-password', resetInput)).status, 200);
  assert.notEqual((await other('auth/reset-password', resetInput)).status, 200);
});
