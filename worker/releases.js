import {userFor} from './accounts.js';
import {selfOperator} from './self-ops.js';

const latest = 'SELECT active, revision, actor FROM release_history ORDER BY revision DESC LIMIT 1';
const reply = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
const fail = (error, status) => reply({error}, status);
const reserved = ['/api/ops', '/api/self-ops', '/api/account', '/api/analytics', '/api/repair-health', '/recovery-v2'];

async function status(db) {
  const {results: history} = await db.prepare(
    'SELECT revision, active, actor, reason, changed_at FROM release_history ORDER BY revision DESC LIMIT 20'
  ).all();
  return reply({active: history[0].active, revision: history[0].revision, history});
}

async function probe(request, env) {
  if (!env.BASELINE?.fetch) return reply({ok: false}, 503);
  const get = path => env.BASELINE.fetch(new Request(new URL(path, request.url), {
    redirect: 'manual', signal: AbortSignal.timeout(5000)
  }));
  try {
    const [health, page] = await Promise.all([get('/api/showcase'), get('/')]);
    const body = health.ok ? await health.json() : null;
    const ok = Boolean(body?.worker?.reachable && body?.worker?.database && page.ok &&
      page.headers.get('Content-Type')?.toLowerCase().includes('text/html'));
    return reply({ok}, ok ? 200 : 503);
  } catch {
    return reply({ok: false}, 503);
  }
}

async function changeRelease(request, env) {
  if(new URL(request.url).origin!==(env.APP_ORIGIN||'https://incidentpilot-ai.incidentpilot-ai.workers.dev'))return fail('Invalid origin',403);
  const actor = await userFor(request, env.DB);
  if (!await selfOperator(env.DB, actor)) return fail('Owner access required', 403);
  if (new URL(request.url).pathname.endsWith('/probe')) {
    return request.method === 'GET' ? probe(request, env) : fail('Method not allowed', 405);
  }
  if (request.method === 'GET') return status(env.DB);
  if (request.method !== 'POST') return fail('Method not allowed', 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return fail('Same-origin JSON required', 403);
  }
  const raw = await request.text();
  if (raw.length > 2048) return fail('Request too large', 413);
  let input;
  try { input = JSON.parse(raw); } catch { return fail('Invalid JSON', 400); }
  if (input?.confirm !== true) return fail('Confirm the release change', 403);
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!['current', 'baseline'].includes(input.target) || !Number.isSafeInteger(input.revision) ||
      input.revision < 0 || !reason || reason.length > 500) return fail('Invalid release change', 400);
  if (input.target === 'baseline' && !env.BASELINE?.fetch) return fail('Baseline unavailable', 503);
  const result = await env.DB.prepare(
    `INSERT INTO release_history (revision, active, actor, reason, changed_at)
     SELECT revision + 1, ?, ?, ?, ? FROM (${latest}) WHERE revision = ? AND active <> ?`
  ).bind(input.target, actor.id, reason, Date.now(), input.revision, input.target).run();
  if (!result.meta.changes) return fail('Selection changed or target already active', 409);
  return status(env.DB);
}

export async function routeRelease(request, env, ctx, current) {
  const {pathname} = new URL(request.url);
  if (pathname === '/api/recovery-health' && request.method === 'GET') return probe(request,env);
  if (pathname === '/api/releases' || pathname === '/api/releases/probe') return changeRelease(request, env);
  if (reserved.some(path => pathname === path || pathname.startsWith(path + '/'))) return current();
  const selected = await env.DB.prepare(latest).first();
  if (selected?.active === 'current') {
    if (selected.actor === 'system:asset-repair' && !pathname.startsWith('/api/')) {
      const response = await env.REPAIR_ASSETS.fetch(request);
      if (response.status !== 404 || !pathname.startsWith('/assets/')) return response;
    }
    return current();
  }
  if (selected?.active === 'baseline' && env.BASELINE?.fetch) {
    const response = await env.BASELINE.fetch(request);
    // Recovery's current bundle and previously open tabs may reference newer hashes.
    if (pathname.startsWith('/assets/') && response.status === 404) return current();
    return response;
  }
  return fail('Selected release unavailable', 503);
}
