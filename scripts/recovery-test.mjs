#!/usr/bin/env node
/**
 * Reliability test: a lost agent session must not leave a job stuck, and a healthy one must never be robbed.
 *
 * Run it against an API started with tiny recovery windows (the real ones are minutes long):
 *   WORKER_ONLINE_WINDOW_SEC=3 WORKER_MIN_WINDOW_SEC=3 RECOVERY_GRACE_SEC=2 REAPER_INTERVAL_SEC=1 MAX_JOB_ATTEMPTS=2 \
 *     PORT=4201 npm run start -w backend
 *   node scripts/recovery-test.mjs http://localhost:4201/api
 *
 * Uses its own projects and workers and deletes them afterwards. Takes about 75 seconds (it waits out a 1-minute run limit).
 * Do not run it against an API that serves real agent sessions: the tiny windows would recover their jobs.
 */
const BASE = process.argv[2] ?? 'http://localhost:4201/api';
const unique = `Recovery ${Date.now()}`;
let passed = 0;
let failed = 0;

const check = (name, cond, extra) => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); }
};

async function call(method, path, body, workerId) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (workerId) headers['X-AIDMP-Worker'] = workerId;
  if (process.env.AGENT_API_TOKEN) headers.Authorization = `Bearer ${process.env.AGENT_API_TOKEN}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, data: json?.data, json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeoutMs = 25_000, everyMs = 400) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(everyMs);
  }
}

/** A session that pings every second, like the plugin does. Returns a function that stops it. */
function keepAlive(workerId) {
  const t = setInterval(() => call('POST', `/workers/${workerId}/heartbeat`).catch(() => undefined), 1000);
  return () => clearInterval(t);
}

const made = { projects: [], workers: [], agents: [] };
async function project(name, extra = {}) {
  const r = await call('POST', '/projects', { name: `${unique} ${name}`, kind: 'EXISTING', gitRepoUrl: 'https://github.com/example/recovery', ...extra });
  made.projects.push(r.data.id);
  return r.data;
}
async function worker(name, heartbeatSec) {
  const r = await call('POST', '/workers/register', { name: `${unique} ${name}`, workspacePath: `/tmp/${name}`, ...(heartbeatSec ? { heartbeatSec } : {}) });
  made.workers.push(r.data.id);
  return r.data;
}
const queueFeature = (p) => call('POST', `/projects/${p.id}/jobs`, { type: 'FEATURE', title: 'Add export', instructions: 'CSV export' }).then((r) => r.data);
// Each session only takes jobs of its own project, so the scenarios can run side by side.
const claim = (w, p) => call('GET', `/workers/${w.id}/next?timeoutSec=5&projectId=${p.id}`, undefined, w.id).then((r) => r.data);
const job = (id) => call('GET', `/jobs/${id}`).then((r) => r.data);

console.log(`Recovery test against ${BASE}\n`);
const health = await call('GET', '/health');
if (health.status !== 200) { console.error('API not reachable'); process.exit(2); }
// The recovery loop stays quiet for a few seconds after AIDMP starts, so sessions can check in. Wait it out.
await sleep(6000);

// Remove what an earlier, interrupted run may have left behind.
for (const p of (await call('GET', '/projects?search=Recovery')).data ?? []) if (/^Recovery \d+ /.test(p.name)) await call('DELETE', `/projects/${p.id}`);
for (const w of (await call('GET', '/workers')).data ?? []) if (/^Recovery \d+ /.test(w.name) && !w.currentJob) await call('DELETE', `/workers/${w.id}`);

// ───────── 1. A lost session: requeue, clean up, attempt 2, then fail ─────────
async function scenarioLost() {
  const p = await project('Lost');
  const agent = (await call('POST', '/agents', { name: `${unique} Dev1`, type: 'DEVELOPER', projectId: p.id })).data;
  made.agents.push(agent.id);
  const tA = (await call('POST', '/tasks', { projectId: p.id, title: 'In progress task', status: 'IN_PROGRESS' })).data;
  const tB = (await call('POST', '/tasks', { projectId: p.id, title: 'Testing task', status: 'TESTING' })).data;
  const tC = (await call('POST', '/tasks', { projectId: p.id, title: 'Done task', status: 'DONE' })).data;
  const exec = await call('POST', `/agents/${agent.id}/executions`, { taskId: tA.id });
  const j = await queueFeature(p);
  const w1 = await worker('lost-1');
  const first = await claim(w1, p);
  check('[lost] first pickup is attempt 1 without a recovery note', first.job.attempt === 1 && first.job.recoveryNote === null, first.job);

  // w1 goes silent. AIDMP should take the job back.
  const requeued = await until(async () => { const x = await job(j.id); return x.status === 'QUEUED' ? x : null; });
  check('[lost] job is requeued after the session goes silent', !!requeued, await job(j.id));
  check('[lost] recovery note names attempt and the orphaned tasks', /attempt 2 of 2/.test(requeued?.recoveryNote ?? '') && requeued.recoveryNote.includes(`#${tA.number}`) && requeued.recoveryNote.includes(`#${tB.number}`) && !requeued.recoveryNote.includes(`#${tC.number}`), requeued?.recoveryNote);
  const tasks = (await call('GET', `/tasks?projectId=${p.id}`)).data;
  const st = (n) => tasks.find((t) => t.number === n)?.status;
  check('[lost] half-done tasks go back to TODO; finished work stays DONE', st(tA.number) === 'TODO' && st(tB.number) === 'TODO' && st(tC.number) === 'DONE', tasks.map((t) => [t.number, t.status]));
  const ag = (await call('GET', `/agents/${agent.id}`)).data;
  const ex = ag.executions.find((e) => e.id === exec.data.id);
  check('[lost] the dangling execution is closed as FAILED with a duration', ex?.status === 'FAILED' && !!ex.finishedAt && ex.durationMs >= 0, ex);
  check('[lost] the agent is no longer shown as working', ag.status === 'IDLE' && ag.currentTask === null, { status: ag.status });
  const acts = (await call('GET', `/projects/${p.id}/activities?limit=20`)).data;
  check('[lost] the activity feed says what happened', acts.some((a) => a.action === 'job.recovered.requeued' && /attempt 2 of 2/.test(a.message)), acts.map((a) => a.action));
  check('[lost] the dead session no longer holds the job', requeued?.worker === null);

  // A second session picks it up with the note.
  const w2 = await worker('lost-2');
  const second = await claim(w2, p);
  check('[lost] second session gets attempt 2 and the recovery note', second.job.id === j.id && second.job.attempt === 2 && /previous agent session was lost/.test(second.job.recoveryNote ?? ''), second.job);

  // It dies too: the attempts are used up, so the job fails instead of looping forever.
  const failedJob = await until(async () => { const x = await job(j.id); return x.status === 'FAILED' ? x : null; });
  check('[lost] after the last attempt the job FAILS instead of looping', !!failedJob && /lost 2 times/.test(failedJob.summary ?? '') && !!failedJob.finishedAt, failedJob);
  const notes = (await call('GET', '/notifications')).data;
  check('[lost] a failed job shows up in notifications', notes.some((n) => n.kind === 'job' && n.link === `/projects/${p.id}`), notes.filter((n) => n.kind === 'job'));
}

// ───────── 2. The user asked to stop, then the session died ─────────
async function scenarioCancel() {
  const p = await project('Cancel');
  const j = await queueFeature(p);
  const w = await worker('cancel-1');
  const stopBeat = keepAlive(w.id);
  await claim(w, p);
  const req = await call('POST', `/jobs/${j.id}/cancel`);
  check('[cancel] stop is requested while the session is online', req.data.status === 'RUNNING' && req.data.cancelRequested === true, req.data);
  stopBeat(); // the session dies before it can obey
  const done = await until(async () => { const x = await job(j.id); return x.status === 'CANCELLED' ? x : null; });
  check('[cancel] a stop request on a dead session finishes as CANCELLED, not requeued', !!done && /Stopped while the agent session was offline/.test(done.summary ?? ''), await job(j.id));
}

// ───────── 3. Paused, then the session died ─────────
async function scenarioPaused() {
  const p = await project('Paused');
  const j = await queueFeature(p);
  const w = await worker('paused-1');
  const stopBeat = keepAlive(w.id);
  await claim(w, p);
  await call('POST', `/jobs/${j.id}/pause`);
  const cp = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w.id);
  check('[paused] the job is paused', cp.data.action === 'paused' && cp.data.reason === 'USER', cp.data);
  stopBeat();
  const back = await until(async () => { const x = await job(j.id); return x.status === 'QUEUED' ? x : null; });
  check('[paused] a paused job is requeued, still marked pause-requested', !!back && back.pauseRequested === true, await job(j.id));
  const w2 = await worker('paused-2');
  const stop2 = keepAlive(w2.id);
  await claim(w2, p);
  const cp2 = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w2.id);
  check("[paused] the next session pauses at its first checkpoint (the user's pause is kept)", cp2.data.action === 'paused', cp2.data);
  await call('POST', `/jobs/${j.id}/resume`);
  const cp3 = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w2.id);
  check('[paused] resume lets it continue', cp3.data.action === 'continue', cp3.data);
  stop2();
  await call('POST', `/jobs/${j.id}/cancel`);
}

// ───────── 4. Heartbeats keep a quiet session alive ─────────
async function scenarioHeartbeat() {
  const p = await project('Heartbeat');
  const j = await queueFeature(p);
  const w = await worker('hb-1', 1);
  const stopBeat = keepAlive(w.id);
  await claim(w, p);
  await sleep(9000); // well past the point where a silent session is declared lost (5 s)
  const x = await job(j.id);
  check('[heartbeat] a session that only sends heartbeats keeps its job', x.status === 'RUNNING' && x.worker?.id === w.id && x.worker.online === true, x);
  const refused = await call('POST', `/jobs/${j.id}/requeue`);
  check('[heartbeat] requeue is refused while the session is online', refused.status === 409, refused.json);
  stopBeat();
  const lost = await until(async () => { const y = await job(j.id); return y.status === 'QUEUED' ? y : null; });
  check('[heartbeat] once the heartbeats stop, the job is taken back', !!lost, await job(j.id));
  await call('POST', `/jobs/${j.id}/cancel`);
}

// ───────── 5. Run-time limit pauses, resume grants a new window ─────────
async function scenarioTimeLimit() {
  const p = await project('Limit');
  await call('PUT', `/projects/${p.id}/settings`, { maxRunMinutes: 1 });
  const j = await queueFeature(p);
  const w = await worker('limit-1', 1);
  const stopBeat = keepAlive(w.id);
  await claim(w, p);
  const early = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w.id);
  check('[limit] within the limit the job continues', early.data.action === 'continue' && early.data.settings.maxRunMinutes === 1, early.data);
  await sleep(62_000);
  const late = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w.id);
  check('[limit] after the limit the job is paused with the reason', late.data.action === 'paused' && late.data.reason === 'TIME_LIMIT', late.data);
  const paused = await job(j.id);
  check('[limit] the UI sees PAUSED / TIME_LIMIT', paused.status === 'PAUSED' && paused.pauseReason === 'TIME_LIMIT', paused);
  const acts = (await call('GET', `/projects/${p.id}/activities?limit=10`)).data;
  check('[limit] the activity feed explains the pause', acts.some((a) => a.action === 'job.time_limit' && /1-minute run-time limit/.test(a.message)), acts.map((a) => a.action));
  await call('POST', `/jobs/${j.id}/resume`);
  const after = await call('GET', `/jobs/${j.id}/checkpoint?timeoutSec=1`, undefined, w.id);
  check('[limit] resume starts a fresh window', after.data.action === 'continue', after.data);
  stopBeat();
  await call('POST', `/jobs/${j.id}/cancel`);
}

await Promise.all([scenarioLost(), scenarioCancel(), scenarioPaused(), scenarioHeartbeat(), scenarioTimeLimit()]);

// Cleanup
for (const id of made.workers) await call('DELETE', `/workers/${id}`);
for (const id of made.projects) await call('DELETE', `/projects/${id}`);
for (const id of made.agents) await call('DELETE', `/agents/${id}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
