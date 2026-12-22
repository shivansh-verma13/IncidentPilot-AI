import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {checkRelease} from '../worker/auto-rollback.js';

const healthy = async request => {
  const path = new URL(request.url).pathname;
  if (path === '/') return new Response('<script type="module" src="/assets/app.js"></script>', {
    headers: {'Content-Type': 'text/html'}
  });
  if (path === '/api/showcase') return Response.json({worker: {reachable: true, database: true}});
  assert.equal(path, '/assets/app.js');
  return new Response('export default 1;', {headers: {'Content-Type': 'text/javascript'}});
};
const unavailable = async () => new Response(null, {status: 503});

// A probe starts with the root request. Both probes may run in a single scheduled invocation.
function perProbe(...handlers) {
  let index = -1;
  return request => {
    if (new URL(request.url).pathname === '/') index++;
    return handlers[index](request);
  };
}

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const name of ['0010_releases', '0012_release_probes']) {
    db.exec(readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8'));
  }
  const prepare = (sql, args = []) => ({
    bind: (...values) => prepare(sql, values),
    run: async () => ({meta: db.prepare(sql).run(...args)}),
    first: async () => db.prepare(sql).get(...args)
  });
  const poll = async (minute, current = unavailable, baseline = healthy) => {
    const env = {DB: {prepare}, BASELINE: {fetch: baseline}};
    return (await checkRelease(env, current, minute * 60000)).outcome;
  };
  const history = () => db.prepare('SELECT * FROM release_history ORDER BY revision').all();
  return {db, poll, history};
}

test('three consecutive failures switch once with an audit record; duplicate, earlier and skipped minutes do not count', async t => {
  const {poll, history} = setup(t);
  assert.equal(await poll(1), 'observing');
  assert.equal(await poll(1), 'duplicate');
  assert.equal(await poll(0), 'duplicate');
  assert.equal(await poll(3), 'observing');
  assert.equal(await poll(4), 'observing');
  assert.equal(await poll(5), 'rolled-back');
  assert.equal(await poll(6, healthy), 'inactive');
  const rows = history();
  assert.equal(rows.length, 2);
  assert.equal(rows[1].revision, 1);
  assert.equal(rows[1].active, 'baseline');
  assert.equal(rows[1].actor, 'system:health-check');
  assert.equal(rows[1].changed_at, 300000);
});

test('current recovery during the final recheck resets the failure streak', async t => {
  const {poll, history} = setup(t);
  await poll(1);
  await poll(2);
  assert.equal(await poll(3, perProbe(unavailable, healthy)), 'healthy');
  assert.equal(await poll(4), 'observing');
  assert.equal(await poll(5, healthy), 'healthy');
  assert.equal(await poll(6), 'observing');
  assert.equal(history().length, 1);
});

test('an unhealthy backup at observation or recheck prevents a switch', async t => {
  const {poll, history} = setup(t);
  const brokenAsset = request => new URL(request.url).pathname.endsWith('.js')
    ? new Response('<html></html>', {headers: {'Content-Type': 'text/html'}}) : healthy(request);
  await poll(1);
  assert.equal(await poll(2, unavailable, brokenAsset), 'baseline-unavailable');
  assert.equal(await poll(3), 'observing');
  assert.equal(await poll(4), 'observing');
  assert.equal(await poll(5, unavailable, perProbe(healthy, brokenAsset)), 'baseline-unavailable');
  assert.equal(await poll(6), 'observing');
  assert.equal(history().length, 1);
});

test('an owner switch during the final probe wins the revision check', async t => {
  const {db, poll, history} = setup(t);
  await poll(1);
  await poll(2);
  const ownerSwitch = request => {
    if (new URL(request.url).pathname === '/') {
      db.prepare('INSERT INTO release_history VALUES(?, ?, ?, ?, ?)').run(1, 'baseline', 'owner', 'Owner rollback', 180000);
    }
    return healthy(request);
  };
  assert.equal(await poll(3, unavailable, perProbe(healthy, ownerSwitch)), 'unchanged');
  assert.deepEqual(history().map(row => row.actor), ['system', 'owner']);
});
