import {probeRelease} from './probe.js';

const latest = 'SELECT revision, active, actor FROM release_history ORDER BY revision DESC LIMIT 1';
const automatedBaseline = "active = 'baseline' AND actor = 'system:health-check'";
const recentReturn = `SELECT 1 FROM release_history WHERE active = 'current'
  AND actor IN ('system:asset-repair', 'system:recovered') AND changed_at > ?`;
const day = 86400000;

async function examine(env, currentFetch) {
  const origin = env.APP_ORIGIN || 'https://incidentpilot-ai.incidentpilot-ai.workers.dev';
  const [diagnosis, baseline] = await Promise.all([
    probeRelease(currentFetch, origin),
    probeRelease(request => env.BASELINE.fetch(request), origin)
  ]);
  let mode = 'none';
  let candidate = diagnosis;
  if (diagnosis === 'healthy') mode = 'native';
  else if (['html', 'javascript'].includes(diagnosis) && env.REPAIR_ASSETS?.fetch) {
    mode = 'assets';
    candidate = await probeRelease(request => {
      const path = new URL(request.url).pathname;
      return path === '/api' || path.startsWith('/api/') ? currentFetch(request) : env.REPAIR_ASSETS.fetch(request);
    }, origin);
  }
  return {diagnosis, baseline, candidate, mode,
    eligible: mode !== 'none' && baseline === 'healthy' && candidate === 'healthy'};
}

export async function repairRelease(env, currentFetch, now = Date.now()) {
  const selected = await env.DB.prepare(
    `SELECT revision, EXISTS (${recentReturn}) AS cooling FROM (${latest}) WHERE ${automatedBaseline}`
  ).bind(now - day).first();
  if (!selected) return {outcome: 'inactive'};
  if (selected.cooling) return {outcome: 'cooldown'};
  const revision = selected.revision;
  const minute = Math.floor(now / 60000);
  const observation = await examine(env, currentFetch);
  const {diagnosis, baseline, candidate, mode, eligible} = observation;
  const state = await env.DB.prepare(
    `INSERT INTO release_repair_state(revision, minute, attempts, diagnosis, baseline, candidate, mode, successes)
     SELECT revision, ?, 1, ?, ?, ?, ?, ? FROM (${latest}) WHERE revision = ? AND ${automatedBaseline}
     ON CONFLICT(revision) DO UPDATE SET
       successes = CASE WHEN excluded.successes = 0 THEN 0
         WHEN mode = excluded.mode AND minute = excluded.minute - 1 THEN MIN(successes + 1, 5)
         ELSE 1 END,
       minute = excluded.minute, attempts = attempts + 1, diagnosis = excluded.diagnosis,
       baseline = excluded.baseline, candidate = excluded.candidate, mode = excluded.mode
     WHERE minute < excluded.minute RETURNING successes`
  ).bind(minute, diagnosis, baseline, candidate, mode, +eligible, revision).first();
  if (!state) return {outcome: 'duplicate'};
  if (!eligible) return {outcome: 'blocked'};
  if (state.successes < 5) return {outcome: 'observing'};
  const final = await examine(env, currentFetch);
  if (!final.eligible || final.mode !== mode) {
    await env.DB.prepare(
      'UPDATE release_repair_state SET successes=0, diagnosis=?, baseline=?, candidate=?, mode=? WHERE revision=? AND minute=?'
    ).bind(final.diagnosis, final.baseline, final.candidate, final.mode, revision, minute).run();
    return {outcome: 'blocked'};
  }
  const assets = mode === 'assets';
  const result = await env.DB.prepare(
    `INSERT INTO release_history(revision, active, actor, reason, changed_at)
     SELECT revision + 1, 'current', ?, ?, ? FROM (${latest})
     WHERE revision = ? AND ${automatedBaseline} AND NOT EXISTS (${recentReturn})
       AND EXISTS (SELECT 1 FROM release_repair_state WHERE revision=? AND minute=? AND mode=? AND successes=5)`
  ).bind(assets ? 'system:asset-repair' : 'system:recovered',
    assets ? 'Verified bundled repair assets with the current API across five checks and a final recheck.'
           : 'Current release recovered across five checks and a final recheck.',
    now, revision, now - day, revision, minute, mode).run();
  if (!result.meta.changes) return {outcome: 'unchanged'};
  return {outcome: assets ? 'repaired' : 'recovered'};
}
