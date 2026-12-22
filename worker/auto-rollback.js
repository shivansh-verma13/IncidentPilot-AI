import {probeRelease} from './probe.js';
const latest = 'SELECT revision, active, actor FROM release_history ORDER BY revision DESC LIMIT 1';
const origin = 'https://incidentpilot-ai.incidentpilot-ai.workers.dev';

export async function checkRelease(env, currentFetch, now = Date.now()) {
  const selected = await env.DB.prepare(latest).first();
  if (selected?.active !== 'current') return {outcome: 'inactive'};
  const serving = request => selected.actor === 'system:asset-repair' && !new URL(request.url).pathname.startsWith('/api/')
    ? env.REPAIR_ASSETS.fetch(request) : currentFetch(request);
  const minute = Math.floor(now / 60000);
  const baselineFetch = request => env.BASELINE.fetch(request);
  const appOrigin = env.APP_ORIGIN || origin;
  const [diagnosis, backup] = await Promise.all([
    probeRelease(serving, appOrigin), probeRelease(baselineFetch, appOrigin)
  ]);
  const currentOk = diagnosis === 'healthy', baselineOk = backup === 'healthy';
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
    probeRelease(serving, appOrigin), probeRelease(baselineFetch, appOrigin)
  ]);
  if (currentRecheck === 'healthy' || baselineRecheck !== 'healthy') {
    await env.DB.prepare(
      'UPDATE release_probe_state SET failures=0,current_ok=?,baseline_ok=? WHERE singleton=1 AND revision=? AND minute=?'
    ).bind(+(currentRecheck === 'healthy'), +(baselineRecheck === 'healthy'), selected.revision, minute).run();
    return {outcome: currentRecheck === 'healthy' ? 'healthy' : 'baseline-unavailable'};
  }
  const result = await env.DB.prepare(
    `INSERT INTO release_history(revision, active, actor, reason, changed_at)
     SELECT revision + 1, 'baseline', 'system:health-check',
       ?, ?
     FROM (${latest}) WHERE revision=? AND active='current'
       AND EXISTS (SELECT 1 FROM release_probe_state WHERE singleton=1 AND revision=? AND minute=? AND failures=3)`
  ).bind(`Three consecutive current-release failures. Confirmed failure: ${currentRecheck}. Healthy baseline verified.`, now, selected.revision, selected.revision, minute).run();
  return {outcome: result.meta.changes ? 'rolled-back' : 'unchanged'};
}
