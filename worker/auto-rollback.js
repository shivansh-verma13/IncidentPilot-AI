const latest = 'SELECT revision, active FROM release_history ORDER BY revision DESC LIMIT 1';
const origin = 'https://incidentpilot-ai.incidentpilot-ai.workers.dev';

async function probeRelease(fetchRelease, appOrigin) {
  try {
    const signal = AbortSignal.timeout(8000);
    const get = path => fetchRelease(new Request(new URL(path, appOrigin), {
      redirect: 'manual', signal
    }));
    const [page, health] = await Promise.all([get('/'), get('/api/showcase')]);
    if (page.status !== 200 || health.status !== 200 ||
        !page.headers.get('Content-Type')?.toLowerCase().includes('text/html')) return false;
    const [html, status] = await Promise.all([page.text(), health.json()]);
    if (status?.worker?.reachable !== true || status?.worker?.database !== true) return false;
    // The Vite entry in the served HTML is the script a browser will request.
    const src = html.match(/<script\b[^>]*\bsrc=["'](\/assets\/[a-z0-9._-]+\.js)["']/i)?.[1];
    if (!src) return false;
    const asset = await get(src);
    if (asset.status !== 200 || !/javascript|ecmascript/i.test(asset.headers.get('Content-Type') || '')) return false;
    const reader = asset.body?.getReader();
    if (!reader) return false;
    try {
      const {value} = await reader.read();
      return Boolean(value?.byteLength);
    } finally {
      await reader.cancel();
    }
  } catch {
    return false;
  }
}

export async function checkRelease(env, currentFetch, now = Date.now()) {
  const selected = await env.DB.prepare(latest).first();
  if (selected?.active !== 'current') return {outcome: 'inactive'};
  const minute = Math.floor(now / 60000);
  const baselineFetch = request => env.BASELINE.fetch(request);
  const appOrigin = env.APP_ORIGIN || origin;
  const [currentOk, baselineOk] = await Promise.all([
    probeRelease(currentFetch, appOrigin), probeRelease(baselineFetch, appOrigin)
  ]);
  const state = await env.DB.prepare(
    `UPDATE release_probe_state SET
       failures = CASE WHEN ? OR NOT ? THEN 0
                       WHEN revision = ? AND minute = ? THEN MIN(failures + 1, 3)
                       ELSE 1 END,
       revision = ?, minute = ?, current_ok = ?, baseline_ok = ?
     WHERE singleton = 1 AND (revision <> ? OR minute < ?)
       AND EXISTS (SELECT 1 FROM (${latest}) WHERE revision = ? AND active = 'current')
     RETURNING failures`
  ).bind(+currentOk, +baselineOk, selected.revision, minute - 1, selected.revision, minute,
    +currentOk, +baselineOk, selected.revision, minute, selected.revision).first();
  if (!state) return {outcome: 'duplicate'};
  if (currentOk) return {outcome: 'healthy'};
  if (!baselineOk) return {outcome: 'baseline-unavailable'};
  if (state.failures < 3) return {outcome: 'observing'};
  const [currentRecheck, baselineRecheck] = await Promise.all([
    probeRelease(currentFetch, appOrigin), probeRelease(baselineFetch, appOrigin)
  ]);
  if (currentRecheck || !baselineRecheck) {
    await env.DB.prepare(
      'UPDATE release_probe_state SET failures=0,current_ok=?,baseline_ok=? WHERE singleton=1 AND revision=? AND minute=?'
    ).bind(+currentRecheck, +baselineRecheck, selected.revision, minute).run();
    return {outcome: currentRecheck ? 'healthy' : 'baseline-unavailable'};
  }
  const result = await env.DB.prepare(
    `INSERT INTO release_history(revision, active, actor, reason, changed_at)
     SELECT revision + 1, 'baseline', 'system:health-check',
       'Three consecutive current-release failures with healthy baseline; independent recheck confirmed.', ?
     FROM (${latest}) WHERE revision=? AND active='current'
       AND EXISTS (SELECT 1 FROM release_probe_state WHERE singleton=1 AND revision=? AND minute=? AND failures=3)`
  ).bind(now, selected.revision, selected.revision, minute).run();
  return {outcome: result.meta.changes ? 'rolled-back' : 'unchanged'};
}
