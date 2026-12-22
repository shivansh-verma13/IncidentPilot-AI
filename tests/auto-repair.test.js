import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {repairRelease} from '../worker/auto-repair.js';

function release(fault = '') {
  return async request => {
    const path = new URL(request.url).pathname;
    if (path === '/api/showcase') {
      if (fault === 'service') return new Response(null, {status: 503});
      return Response.json({worker: {reachable: true, database: fault !== 'database'}});
    }
    if (path === '/') return new Response(fault === 'html' ? '' : '<script src="/assets/app.js"></script>', {
      headers: {'Content-Type': 'text/html'}
    });
    assert.equal(path, '/assets/app.js');
    return new Response(fault === 'javascript' ? null : 'export default 1', {
      headers: {'Content-Type': 'text/javascript'}
    });
  };
}

function fixture(t, owner = 'system:health-check') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const name of ['0010_releases', '0013_release_repairs']) {
    db.exec(readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8'));
  }
  function switchTo(active, actor, now = 0) {
    db.prepare('INSERT INTO release_history SELECT max(revision)+1, ?, ?, ?, ? FROM release_history')
      .run(active, actor, 'Test release change', now);
  }
  switchTo('baseline', owner);
  const prepare = (sql, args = []) => ({
    bind: (...params) => prepare(sql, params),
    first: async () => db.prepare(sql).get(...args),
    run: async () => ({meta: db.prepare(sql).run(...args)})
  });
  const env = {DB: {prepare}, BASELINE: {fetch: release()}, REPAIR_ASSETS: {fetch: release()}};
  return {db, env, switchTo,
    poll: async (minute, current = release()) => (await repairRelease(env, current, minute * 60000)).outcome,
    last: () => db.prepare('SELECT * FROM release_history ORDER BY revision DESC LIMIT 1').get(),
    state: () => db.prepare('SELECT * FROM release_repair_state ORDER BY revision DESC LIMIT 1').get()};
}

test('manual fallback remains selected without probing or recording a repair attempt', async t => {
  const {poll, last, state} = fixture(t, 'owner');
  let calls = 0;
  assert.equal(await poll(1, async () => { calls++; return new Response(); }), 'inactive');
  assert.equal(calls, 0);
  assert.equal(state(), undefined);
  assert.equal(last().actor, 'owner');
});

test('healthy native release returns after five consecutive minutes; duplicate and gap cannot advance the streak', async t => {
  const {poll, last, state} = fixture(t);
  assert.equal(await poll(1), 'observing');
  assert.equal(await poll(1), 'duplicate');
  for (const minute of [3, 4, 5, 6]) assert.equal(await poll(minute), 'observing');
  assert.equal(await poll(7), 'recovered');
  assert.equal(last().active, 'current');
  assert.equal(last().actor, 'system:recovered');
  assert.equal(state().attempts, 6);
});

test('asset repair serves the candidate assets with the raw current API and applies the return cooldown', async t => {
  const {poll, last, state, env, switchTo} = fixture(t);
  const paths = [];
  env.REPAIR_ASSETS.fetch = req => {
    paths.push(new URL(req.url).pathname);
    return release()(req);
  };
  for (let minute = 1; minute < 5; minute++) {
    assert.equal(await poll(minute, release('html')), 'observing');
  }
  assert.equal(await poll(5, release('javascript')), 'repaired');
  assert.equal(last().actor, 'system:asset-repair');
  assert.equal(state().diagnosis, 'javascript');
  assert.ok(paths.includes('/') && paths.includes('/assets/app.js'));
  assert.ok(!paths.includes('/api/showcase'));
  switchTo('baseline', 'system:health-check', 360000);
  assert.equal(await poll(6), 'cooldown');
  assert.equal(await poll(1444), 'cooldown');
  assert.equal(await poll(1445), 'observing');
});

test('service and database failures, unhealthy baseline, or bad repair assets block return', async t => {
  const {poll, last, state, env} = fixture(t);
  assert.equal(await poll(1, release('database')), 'blocked');
  assert.equal(state().diagnosis, 'database');
  assert.equal(await poll(2, release('service')), 'blocked');
  env.REPAIR_ASSETS.fetch = release('javascript');
  assert.equal(await poll(3, release('html')), 'blocked');
  assert.equal(state().candidate, 'javascript');
  env.BASELINE.fetch = release('database');
  assert.equal(await poll(4), 'blocked');
  assert.equal(state().baseline, 'database');
  assert.equal(state().successes, 0);
  assert.equal(last().active, 'baseline');
});

test('a different diagnosis on final recheck prevents restoring the observed mode', async t => {
  const {poll, last, state} = fixture(t);
  for (let minute = 1; minute <= 4; minute++) await poll(minute);
  let probes = 0;
  const unstable = req => {
    if (new URL(req.url).pathname === '/') probes++;
    return release(probes < 2 ? '' : 'database')(req);
  };
  assert.equal(await poll(5, unstable), 'blocked');
  assert.equal(last().active, 'baseline');
  assert.equal(state().successes, 0);
});

test('a release change during the final recheck wins the revision guard', async t => {
  const {poll, last, switchTo} = fixture(t);
  for (let minute = 1; minute <= 4; minute++) await poll(minute);
  let probes = 0;
  const concurrent = req => {
    if (new URL(req.url).pathname === '/' && ++probes === 2) {
      switchTo('current', 'owner', 300000);
      switchTo('baseline', 'owner', 300001);
    }
    return release()(req);
  };
  assert.equal(await poll(5, concurrent), 'unchanged');
  assert.equal(last().actor, 'owner');
  assert.equal(last().active, 'baseline');
});
