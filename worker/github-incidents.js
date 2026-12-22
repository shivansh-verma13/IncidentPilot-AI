export async function recordFailedWorkflow(db,snapshot){
 const run=snapshot.workflow;
 if(!run||run.status!=='completed'||!['failure','timed_out'].includes(run.conclusion))return;
 const match=run.url?.match(/^https:\/\/github\.com\/shivansh-verma13\/IncidentPilot-AI\/actions\/runs\/(\d+)$/);
 if(!match)return;
 const now=Date.now(),evidence='GitHub Actions verification '+run.conclusion+' for commit '+run.sha+'. Run: '+run.url+'. Reported '+new Date(snapshot.checkedAt).toISOString()+'.';
 await db.prepare(`INSERT OR IGNORE INTO workspace_incidents(id,user_id,title,service,evidence,created,updated)
  SELECT 'gh_ci_'||?||'_'||o.user_id,o.user_id,?,?,?, ?,? FROM self_operators o
  WHERE (SELECT COUNT(*) FROM workspace_incidents i WHERE i.user_id=o.user_id)<100`)
  .bind(match[1],'GitHub verification failed','incidentpilot-ci',evidence,now,now).run();
}
