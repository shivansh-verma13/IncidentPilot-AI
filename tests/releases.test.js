import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {routeRelease} from '../worker/releases.js';

test('owner can switch the release atomically and retain the recovery controls', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const file of ['0006_accounts', '0009_self_operations', '0010_releases']) {
    sqlite.exec(readFileSync(new URL('../migrations/' + file + '.sql', import.meta.url), 'utf8'));
  }
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({results: sqlite.prepare(sql).all(...args)}),
    first: async () => sqlite.prepare(sql).get(...args),
    run: async () => ({meta: sqlite.prepare(sql).run(...args)})
  });
  const tokens = {owner: 'a'.repeat(43), guest: 'b'.repeat(43)};
  for (const [name, token] of Object.entries(tokens)) {
    sqlite.prepare('INSERT INTO account_users VALUES(?,?,?)').run(name, name, 1);
    sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?)').run(
      createHash('sha256').update(token).digest('base64url'), name, Date.now() + 60000);
  }
  sqlite.prepare('INSERT INTO self_operators VALUES(?)').run('owner');
  const origin = 'https://incidentpilot.example';
  const env = {APP_ORIGIN:origin,DB: {prepare}, BASELINE: {fetch: async r => new Response('baseline ' + r.url)}};
  const call = (path, body, token = tokens.owner, requestOrigin = origin) =>
    routeRelease(new Request(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: {Origin: requestOrigin, Cookie: '__Host-ip_session=' + token, 'Content-Type': 'application/json'},
      body: body && JSON.stringify(body)
    }), env, {}, async () => new Response('current'));
  const path = '/api/releases';
  const change = {confirm: true, target: 'baseline', revision: 0, reason: 'Recovery test'};
  assert.equal((await call(path, undefined, '')).status, 403);
  assert.equal((await call(path, change, tokens.guest)).status, 403);
  assert.equal((await call(path, change, tokens.owner, 'https://other.example')).status, 403);
  assert.equal((await call(path, {...change, confirm: false})).status, 403);
  assert.equal((await call(path, {...change, target: 'unknown'})).status, 400);
  assert.equal(await (await call('/')).text(), 'current');
  const state = await (await call(path, change)).json();
  assert.equal(state.revision, 1);
  assert.equal(state.history[0].actor, 'owner');
  assert.equal(state.history[0].reason, change.reason);
  for (const entry of ['/', '/api/incidents', '/assets/app.js']) {
    assert.equal(await (await call(entry)).text(), 'baseline ' + origin + entry);
  }
  for (const entry of ['/api/account/me','/api/self-ops/status','/api/ops/login','/api/analytics','/recovery']) {
    assert.equal(await (await call(entry)).text(), 'current');
  }
  assert.equal((await call(path, change)).status, 409);
  assert.equal((await call(path, {...change, revision: 1})).status, 409);
  assert.equal((await call(path, {...change, revision: 1, target: 'current'})).status, 200);
  assert.equal(await (await call('/')).text(), 'current');
  assert.equal((await (await call(path)).json()).history.length, 3);
  const probePath = path + '/probe';
  assert.equal((await call(probePath, undefined, tokens.guest)).status, 403);
  assert.equal((await call(probePath)).status, 503);
  env.BASELINE.fetch = async r => {
    assert.equal(r.headers.has('Cookie'), false);
    return new URL(r.url).pathname === '/'
      ? new Response('<!doctype html>', {headers: {'Content-Type': 'text/html'}})
      : Response.json({worker: {reachable: true, database: true}});
  };
  assert.deepEqual(await (await call(probePath)).json(), {ok: true});
});
