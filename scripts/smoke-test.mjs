#!/usr/bin/env node
/**
 * End-to-end API smoke test covering CRUD for projects, documents, tasks (incl. dependencies),
 * agents, tests and errors, plus validation and error handling.
 * Usage: node scripts/smoke-test.mjs [baseUrl]   (default http://localhost:4000/api)
 * Creates its own records and deletes them afterwards.
 */
const BASE = process.argv[2] ?? 'http://localhost:4000/api';
let passed = 0;
let failed = 0;

async function call(method, path, body, { form } = {}) {
  const headers = {};
  if (body && !form) headers['Content-Type'] = 'application/json';
  if (process.env.AGENT_API_TOKEN) headers.Authorization = `Bearer ${process.env.AGENT_API_TOKEN}`;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json, headers: res.headers, text };
}

/** Same as call(), but identifies as an agent worker (heartbeat header). */
async function callAs(workerId, method, path, body) {
  const headers = { 'X-AIDMP-Worker': workerId };
  if (body) headers['Content-Type'] = 'application/json';
  if (process.env.AGENT_API_TOKEN) headers.Authorization = `Bearer ${process.env.AGENT_API_TOKEN}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
}

function pdfBlob() {
  return new Blob(['%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], { type: 'application/pdf' });
}

/** Minimal valid single-page PDF containing `text` (for text-extraction tests). */
function textPdf(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

const unique = `Smoke ${Date.now()}`;

console.log(`Smoke testing ${BASE}\n`);

console.log('Health & reads');
check('GET /health 200', (await call('GET', '/health')).status === 200);
const dash = await call('GET', '/dashboard/stats');
check('GET /dashboard/stats has totals', dash.status === 200 && typeof dash.json.data.totals.projects === 'number', dash.json);
check('GET /git/overview 200', (await call('GET', '/git/overview')).status === 200);
check('GET /tests/summary 200', (await call('GET', '/tests/summary')).status === 200);
check('GET /notifications 200', (await call('GET', '/notifications')).status === 200);
check('GET /search?q=pay 200', (await call('GET', '/search?q=pay')).status === 200);
check('GET unknown route 404', (await call('GET', '/nope')).status === 404);

console.log('\nProjects');
const badProject = await call('POST', '/projects', { name: '' });
check('POST /projects empty name → 400', badProject.status === 400 && badProject.json.error.code === 'VALIDATION_ERROR', badProject.json);
const badDates = await call('POST', '/projects', { name: unique + ' x', startDate: '2026-05-01', expectedEndDate: '2026-04-01' });
check('POST /projects end < start → 400', badDates.status === 400, badDates.json);
const badUrl = await call('POST', '/projects', { name: unique + ' y', gitRepoUrl: 'ftp://nope' });
check('POST /projects bad repo URL → 400', badUrl.status === 400, badUrl.json);

const form = new FormData();
form.append('name', unique);
form.append('description', 'Created by smoke test');
form.append('gitRepoUrl', 'https://github.com/example/smoke-repo');
form.append('startDate', '2026-01-01');
form.append('expectedEndDate', '2026-03-01');
form.append('sow', pdfBlob(), 'smoke-sow.pdf');
const created = await call('POST', '/projects', null, { form });
check('POST /projects multipart with SOW → 201', created.status === 201, created.json);
const project = created.json?.data;
check('project has workspace and 1 document', project?.workspacePath && project?.documents?.length === 1, project);
check('project git repository synced', project?.gitRepository?.provider === 'GITHUB', project?.gitRepository);

const dup = await call('POST', '/projects', { name: unique });
check('POST /projects duplicate name → 409', dup.status === 409, dup.json);

const got = await call('GET', `/projects/${project.id}`);
check('GET /projects/:id 200', got.status === 200 && got.json.data.name === unique);
check('GET /projects/:id bad uuid → 400', (await call('GET', '/projects/not-a-uuid')).status === 400);
check('GET /projects/:id missing → 404', (await call('GET', '/projects/00000000-0000-0000-0000-000000000000')).status === 404);

const upd = await call('PATCH', `/projects/${project.id}`, { status: 'IN_PROGRESS', description: 'Updated' });
check('PATCH /projects/:id status → IN_PROGRESS', upd.status === 200 && upd.json.data.status === 'IN_PROGRESS', upd.json);
const badStatus = await call('PATCH', `/projects/${project.id}`, { status: 'DONE' });
check('PATCH /projects/:id invalid status → 400', badStatus.status === 400);
const list = await call('GET', `/projects?search=${encodeURIComponent(unique)}`);
check('GET /projects?search finds it', list.status === 200 && list.json.data.length === 1, list.json);

console.log('\nDocuments');
const docForm = new FormData();
docForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
const badDoc = await call('POST', `/projects/${project.id}/documents`, null, { form: docForm });
check('POST document .txt → 400', badDoc.status === 400, badDoc.json);
const docForm2 = new FormData();
docForm2.append('file', pdfBlob(), 'second.pdf');
const doc = await call('POST', `/projects/${project.id}/documents`, null, { form: docForm2 });
check('POST document .pdf → 201', doc.status === 201, doc.json);
const docs = await call('GET', `/projects/${project.id}/documents`);
check('GET documents lists 2', docs.json?.data?.length === 2, docs.json);
const dl = await call('GET', `/documents/${doc.json.data.id}/download`);
check('GET document download 200 + attachment', dl.status === 200 && (dl.headers.get('content-disposition') ?? '').includes('attachment') && dl.text.startsWith('%PDF'));
check('DELETE document 204', (await call('DELETE', `/documents/${doc.json.data.id}`)).status === 204);

console.log('\nAgents');
const agent = await call('POST', '/agents', { name: `${unique} Agent`, type: 'DEVELOPER', projectId: project.id });
check('POST /agents → 201', agent.status === 201, agent.json);
const badAgent = await call('POST', '/agents', { name: 'x', type: 'WIZARD' });
check('POST /agents invalid type → 400', badAgent.status === 400);

console.log('\nTasks');
const t1 = await call('POST', '/tasks', { projectId: project.id, title: 'First task', priority: 'HIGH', acceptanceCriteria: '- works', dueDate: '2026-02-01', assigneeId: agent.json.data.id });
check('POST /tasks → 201', t1.status === 201 && t1.json.data.assignee?.id === agent.json.data.id, t1.json);
const t2 = await call('POST', '/tasks', { projectId: project.id, title: 'Second task', dependsOnIds: [t1.json.data.id] });
check('POST /tasks with dependency → 201', t2.status === 201 && t2.json.data.dependencies.length === 1, t2.json);
const cycle = await call('PATCH', `/tasks/${t1.json.data.id}`, { dependsOnIds: [t2.json.data.id] });
check('PATCH creating cycle → 400', cycle.status === 400, cycle.json);
const self = await call('PATCH', `/tasks/${t1.json.data.id}`, { dependsOnIds: [t1.json.data.id] });
check('PATCH self-dependency → 400', self.status === 400, self.json);
const noTitle = await call('POST', '/tasks', { projectId: project.id, title: '' });
check('POST /tasks empty title → 400', noTitle.status === 400);
const badAssignee = await call('POST', '/tasks', { projectId: project.id, title: 'x', assigneeId: '00000000-0000-0000-0000-000000000000' });
check('POST /tasks unknown agent → 400', badAssignee.status === 400);
const moved = await call('PATCH', `/tasks/${t2.json.data.id}`, { status: 'IN_PROGRESS', priority: 'CRITICAL', assigneeId: null });
check('PATCH /tasks status/priority', moved.status === 200 && moved.json.data.status === 'IN_PROGRESS' && moved.json.data.priority === 'CRITICAL', moved.json);
const filtered = await call('GET', `/tasks?projectId=${project.id}&status=IN_PROGRESS`);
check('GET /tasks filtered by status', filtered.json?.data?.length === 1, filtered.json);
const p2 = await call('GET', `/projects/${project.id}`);
check('project task breakdown updated', p2.json.data.taskCount === 2 && p2.json.data.taskBreakdown.IN_PROGRESS === 1, p2.json.data.taskBreakdown);

console.log('\nTests & errors');
const run = await call('POST', '/tests/executions', { projectId: project.id, taskId: t1.json.data.id, suiteName: 'Smoke suite', status: 'FAILED', totalTests: 10, passedTests: 8, failedTests: 2, commitSha: 'abc1234' });
check('POST /tests/executions → 201', run.status === 201, run.json);
const badRun = await call('POST', '/tests/executions', { projectId: project.id, suiteName: 'x', status: 'PASSED', totalTests: 1, passedTests: 2, failedTests: 0 });
check('POST /tests/executions counts invalid → 400', badRun.status === 400);
const err = await call('POST', '/errors', { projectId: project.id, taskId: t1.json.data.id, testExecutionId: run.json.data.id, severity: 'HIGH', message: 'Smoke error', commitSha: 'abc1234' });
check('POST /errors → 201', err.status === 201, err.json);
const resolved = await call('PATCH', `/errors/${err.json.data.id}`, { resolved: true });
check('PATCH /errors resolve', resolved.json?.data?.resolved === true && resolved.json.data.resolvedAt, resolved.json);
const summary = await call('GET', `/tests/summary?projectId=${project.id}`);
check('GET /tests/summary scoped = 80%', summary.json?.data?.successRate === 80, summary.json);
check('DELETE /errors 204', (await call('DELETE', `/errors/${err.json.data.id}`)).status === 204);

console.log('\nAgent integration');
const sowPdf = textPdf('Statement of Work: build a todo app with login');
const sowForm = new FormData();
sowForm.append('file', sowPdf, 'sow.pdf');
const sow = await call('POST', `/projects/${project.id}/documents`, null, { form: sowForm });
const sowText = await call('GET', `/documents/${sow.json?.data?.id}/text`);
check('GET /documents/:id/text extracts PDF text', sowText.status === 200 && sowText.json.data.text.includes('todo app'), sowText.json);

const ctx = await call('GET', `/projects/${project.id}/context`);
check('GET /projects/:id/context', ctx.status === 200 && Array.isArray(ctx.json.data.tasks) && Array.isArray(ctx.json.data.documents), ctx.json);

const bulk = await call('POST', '/tasks/bulk', {
  projectId: project.id,
  actorName: 'Kiro',
  tasks: [
    { key: 'setup', title: 'Project setup', priority: 'HIGH' },
    { key: 'api', title: 'Build API', dependsOnKeys: ['setup'] },
    { key: 'ui', title: 'Build UI', dependsOnKeys: ['setup', 'api'], dependsOnIds: [t2.json.data.id] },
  ],
});
check('POST /tasks/bulk → 201 with deps', bulk.status === 201 && bulk.json.data.length === 3 && bulk.json.data.find((t) => t.key === 'ui').dependencies.length === 3, bulk.json);
const bulkCycle = await call('POST', '/tasks/bulk', { projectId: project.id, tasks: [{ key: 'a', title: 'A', dependsOnKeys: ['b'] }, { key: 'b', title: 'B', dependsOnKeys: ['a'] }] });
check('POST /tasks/bulk cycle → 400', bulkCycle.status === 400, bulkCycle.json);
const setupTask = bulk.json.data.find((t) => t.key === 'setup');

const exec = await call('POST', `/agents/${agent.json.data.id}/executions`, { taskId: setupTask.id });
check('POST /agents/:id/executions → 201', exec.status === 201, exec.json);
const logs = await call('POST', `/executions/${exec.json.data.id}/logs`, { lines: [{ message: 'Installing deps' }, { level: 'warn', message: 'Slow network' }] });
check('POST /executions/:id/logs', logs.status === 200 && logs.json.data.appended === 2, logs.json);
const agentWorking = await call('GET', `/agents/${agent.json.data.id}`);
check('agent is WORKING on task', agentWorking.json.data.status === 'WORKING' && agentWorking.json.data.currentTask?.id === setupTask.id, agentWorking.json.data);

const commit = await call('POST', '/git/activities', { projectId: project.id, taskId: setupTask.id, type: 'COMMIT', title: 'chore: scaffold', branch: 'main', sha: 'deadbeefcafe', authorName: 'Kiro', additions: 120 });
check('POST /git/activities commit → 201', commit.status === 201, commit.json);
const commitNoSha = await call('POST', '/git/activities', { projectId: project.id, type: 'COMMIT', title: 'x', branch: 'main', authorName: 'Kiro' });
check('POST /git/activities commit w/o sha → 400', commitNoSha.status === 400);

const fin = await call('POST', `/executions/${exec.json.data.id}/finish`, { status: 'COMPLETED', summary: 'Setup done' });
check('POST /executions/:id/finish', fin.status === 200 && fin.json.data.durationMs >= 0, fin.json);
const finAgain = await call('POST', `/executions/${exec.json.data.id}/finish`, { status: 'COMPLETED' });
check('finish twice → 409', finAgain.status === 409);

const act = await call('POST', `/projects/${project.id}/activities`, { actorName: 'Kiro', action: 'note', message: 'Smoke note' });
check('POST /projects/:id/activities → 201', act.status === 201);

console.log('\nApprovals (human-in-the-loop)');
const ap = await call('POST', '/approvals', { projectId: project.id, agentId: agent.json.data.id, taskId: setupTask.id, type: 'DECISION', title: 'Pick DB', options: ['Postgres', 'SQLite'] });
check('POST /approvals → 201 PENDING', ap.status === 201 && ap.json.data.status === 'PENDING', ap.json);
const waitShort = await call('GET', `/approvals/${ap.json.data.id}/wait?timeoutSec=1`);
check('wait times out while pending', waitShort.status === 200 && waitShort.json.data.status === 'PENDING');
const badChoice = await call('POST', `/approvals/${ap.json.data.id}/respond`, { status: 'ANSWERED', choice: 'Mongo' });
check('respond with invalid choice → 400', badChoice.status === 400);
// Long-poll resolves when the user answers.
const waiter = call('GET', `/approvals/${ap.json.data.id}/wait?timeoutSec=20`);
await new Promise((r) => setTimeout(r, 300));
const t0 = Date.now();
const answered = await call('POST', `/approvals/${ap.json.data.id}/respond`, { status: 'ANSWERED', choice: 'Postgres', response: 'Use Postgres 16' });
check('respond → ANSWERED', answered.status === 200 && answered.json.data.choice === 'Postgres', answered.json);
const woke = await waiter;
check('long-poll wakes on response', woke.json?.data?.status === 'ANSWERED' && Date.now() - t0 < 5000, woke.json);
const twice = await call('POST', `/approvals/${ap.json.data.id}/respond`, { status: 'APPROVED' });
check('respond twice → 409', twice.status === 409);
const ap2 = await call('POST', '/approvals', { projectId: project.id, type: 'QUESTION', title: 'Which port?' });
check('cancel approval', (await call('POST', `/approvals/${ap2.json.data.id}/cancel`, { reason: 'not needed' })).json?.data?.status === 'CANCELLED');
const pend = await call('GET', `/approvals?projectId=${project.id}&status=PENDING`);
check('GET /approvals filtered', pend.status === 200 && pend.json.data.length === 0, pend.json);

console.log('\nJobs and workers (UI-driven development)');
const emptyProj = await call('POST', '/projects', { name: `${unique} NoSow` });
const noSow = await call('POST', `/projects/${emptyProj.json.data.id}/jobs`, { type: 'BUILD_PROJECT' });
check('create job without SOW → 400', noSow.status === 400, noSow.json);
await call('DELETE', `/projects/${emptyProj.json.data.id}`);

const wk = await call('POST', '/workers/register', { name: `${unique} Kiro`, workspacePath: '/tmp/ws-1' });
check('POST /workers/register → 201 online', wk.status === 201 && wk.json.data.online === true, wk.json);
const wk2 = await call('POST', '/workers/register', { name: `${unique} Kiro`, workspacePath: '/tmp/ws-1' });
check('register is idempotent for same name + workspace', wk2.json?.data?.id === wk.json.data.id);
const wid = wk.json.data.id;
const asWorker = (m, p, b) => callAs(wid, m, p, b);

const idle = await asWorker('GET', `/workers/${wid}/next?timeoutSec=1`);
check('next with empty queue → job null', idle.status === 200 && idle.json.data.job === null, idle.json);

const job = await call('POST', `/projects/${project.id}/jobs`, { instructions: 'Use TypeScript' });
check('POST /projects/:id/jobs → 201 QUEUED', job.status === 201 && job.json.data.status === 'QUEUED', job.json);
const dupJob = await call('POST', `/projects/${project.id}/jobs`, {});
check('second active job for project → 409', dupJob.status === 409, dupJob.json);

const claimed = await asWorker('GET', `/workers/${wid}/next?timeoutSec=5`);
check('worker claims the job', claimed.json?.data?.job?.id === job.json.data.id && claimed.json.data.job.status === 'RUNNING' && claimed.json.data.job.instructions === 'Use TypeScript', claimed.json);
check('claimed job carries project info', claimed.json?.data?.job?.project?.id === project.id);
const again = await asWorker('GET', `/workers/${wid}/next?timeoutSec=1`);
check('worker asking again gets the same job back (resumed)', again.json?.data?.resumed === true && again.json.data.job.id === job.json.data.id, again.json);
const jid = job.json.data.id;

const cp1 = await asWorker('GET', `/jobs/${jid}/checkpoint?timeoutSec=1`);
check('checkpoint → continue', cp1.json?.data?.action === 'continue', cp1.json);
const other = await call('POST', '/workers/register', { name: `${unique} Other`, workspacePath: '' });
const cpOther = await callAs(other.json.data.id, 'GET', `/jobs/${jid}/checkpoint?timeoutSec=1`);
check('checkpoint from another worker → stop', cpOther.json?.data?.action === 'stop', cpOther.json);

const pause = await call('POST', `/jobs/${jid}/pause`);
check('pause → pauseRequested', pause.status === 200 && pause.json.data.pauseRequested === true, pause.json);
const cp2 = await asWorker('GET', `/jobs/${jid}/checkpoint?timeoutSec=1`);
check('checkpoint after pause → paused', cp2.json?.data?.action === 'paused', cp2.json);
check('job status is PAUSED', (await call('GET', `/jobs/${jid}`)).json.data.status === 'PAUSED');
// A paused checkpoint wakes up as soon as the user resumes.
const pausedWait = asWorker('GET', `/jobs/${jid}/checkpoint?timeoutSec=20`);
await new Promise((r) => setTimeout(r, 400));
const tResume = Date.now();
const resumed = await call('POST', `/jobs/${jid}/resume`);
check('resume → RUNNING', resumed.status === 200 && resumed.json.data.status === 'RUNNING', resumed.json);
const woke2 = await pausedWait;
check('paused checkpoint wakes on resume', woke2.json?.data?.action === 'continue' && Date.now() - tResume < 6000, woke2.json);

const cancelReq = await call('POST', `/jobs/${jid}/cancel`);
check('cancel running job → stop requested (worker online)', cancelReq.status === 200 && cancelReq.json.data.cancelRequested === true && cancelReq.json.data.status === 'RUNNING', cancelReq.json);
const cp3 = await asWorker('GET', `/jobs/${jid}/checkpoint?timeoutSec=1`);
check('checkpoint after cancel → stop', cp3.json?.data?.action === 'stop', cp3.json);
const done = await asWorker('POST', `/jobs/${jid}/complete`, { status: 'CANCELLED', summary: 'Stopped by user' });
check('complete(CANCELLED)', done.status === 200 && done.json.data.status === 'CANCELLED' && !!done.json.data.finishedAt, done.json);
const doneTwice = await asWorker('POST', `/jobs/${jid}/complete`, { status: 'COMPLETED' });
check('complete twice → 409', doneTwice.status === 409);

// A queued job is picked up by a waiting long-poll as soon as it is created.
const waitingNext = asWorker('GET', `/workers/${wid}/next?timeoutSec=20`);
await new Promise((r) => setTimeout(r, 400));
const tCreate = Date.now();
const job2 = await call('POST', `/projects/${project.id}/jobs`, {});
const got2 = await waitingNext;
check('waiting long-poll receives a new job immediately', got2.json?.data?.job?.id === job2.json.data.id && Date.now() - tCreate < 6000, got2.json);
const finish2 = await asWorker('POST', `/jobs/${job2.json.data.id}/complete`, { status: 'COMPLETED', summary: 'done' });
check('complete(COMPLETED)', finish2.json?.data?.status === 'COMPLETED', finish2.json);

const job3 = await call('POST', `/projects/${project.id}/jobs`, {});
check('cancel queued job → CANCELLED immediately', (await call('POST', `/jobs/${job3.json.data.id}/cancel`)).json?.data?.status === 'CANCELLED');
const jobList = await call('GET', `/jobs?projectId=${project.id}`);
check('GET /jobs lists history', jobList.status === 200 && jobList.json.data.length === 3, jobList.json);
const workers = await call('GET', '/workers');
check('GET /workers shows the worker online', workers.json?.data?.some((w) => w.id === wid && w.online), workers.json);
const noToken = process.env.AGENT_API_TOKEN ? await fetch(BASE + `/workers/${wid}/next?timeoutSec=1`) : null;
if (noToken) check('worker endpoint without token → 401', noToken.status === 401);
check('DELETE /workers/:id 204 (other)', (await call('DELETE', `/workers/${other.json.data.id}`)).status === 204);
check('DELETE /workers/:id 204 (idle worker)', (await call('DELETE', `/workers/${wid}`)).status === 204);

console.log('\nExisting projects and feature work');
const exNoRepo = await call('POST', '/projects', { name: `${unique} Ex0`, kind: 'EXISTING' });
check('existing project without repo URL → 400', exNoRepo.status === 400, exNoRepo.json);
const exRes = await call('POST', '/projects', { name: `${unique} Existing`, kind: 'EXISTING', gitRepoUrl: 'https://github.com/example/legacy-app' });
check('create existing project → 201 kind EXISTING', exRes.status === 201 && exRes.json.data.kind === 'EXISTING' && exRes.json.data.profile === null, exRes.json);
const ex = exRes.json.data;
check('new product is the default kind', project.kind === 'NEW_PRODUCT', project.kind);

const noRepoJob = await call('POST', `/projects/${project.id}/jobs`, { type: 'ANALYZE_REPO' });
// `project` has a repo URL; use a project without one for the negative case.
const bare = await call('POST', '/projects', { name: `${unique} Bare` });
const noRepo = await call('POST', `/projects/${bare.json.data.id}/jobs`, { type: 'ANALYZE_REPO' });
check('analyze without repo URL → 400', noRepo.status === 400, noRepo.json);
await call('DELETE', `/projects/${bare.json.data.id}`);
if (noRepoJob.status === 201) await call('POST', `/jobs/${noRepoJob.json.data.id}/cancel`);

const analyze = await call('POST', `/projects/${ex.id}/jobs`, { type: 'ANALYZE_REPO' });
check('queue repo analysis → 201', analyze.status === 201 && analyze.json.data.type === 'ANALYZE_REPO' && analyze.json.data.branchName === null, analyze.json);
const noTitle2 = await call('POST', `/projects/${ex.id}/jobs`, { type: 'FEATURE', title: 'x', instructions: 'y' });
check('second job while one is active → 409', noTitle2.status === 409);
await call('POST', `/jobs/${analyze.json.data.id}/cancel`);
const noDesc = await call('POST', `/projects/${ex.id}/jobs`, { type: 'FEATURE', title: 'Dark mode' });
check('feature without description → 400', noDesc.status === 400, noDesc.json);
const feat = await call('POST', `/projects/${ex.id}/jobs`, { type: 'FEATURE', title: 'Add dark mode!', instructions: 'Users can switch theme in settings' });
check('queue feature → branch name generated', feat.status === 201 && /^feature\/add-dark-mode-[0-9a-f]{6}$/.test(feat.json.data.branchName), feat.json);

const w2 = await call('POST', '/workers/register', { name: `${unique} P2`, workspacePath: '/tmp/ws-p2' });
const featClaim = await callAs(w2.json.data.id, 'GET', `/workers/${w2.json.data.id}/next?timeoutSec=5`);
const fj = featClaim.json?.data?.job;
check('worker receives feature with title, branch and project kind', fj?.type === 'FEATURE' && fj.title === 'Add dark mode!' && fj.branchName === feat.json.data.branchName && fj.project.kind === 'EXISTING' && fj.project.gitRepoUrl, featClaim.json);
const badPr = await callAs(w2.json.data.id, 'POST', `/jobs/${fj.id}/complete`, { status: 'COMPLETED', prUrl: 'javascript:alert(1)' });
check('complete with non-http prUrl → 400', badPr.status === 400, badPr.json);
const doneFeat = await callAs(w2.json.data.id, 'POST', `/jobs/${fj.id}/complete`, { status: 'COMPLETED', summary: 'Added dark mode', prUrl: 'https://github.com/example/legacy-app/pull/7' });
check('complete feature with prUrl', doneFeat.json?.data?.prUrl === 'https://github.com/example/legacy-app/pull/7', doneFeat.json);
const bug = await call('POST', `/projects/${ex.id}/jobs`, { type: 'BUGFIX', title: 'Login fails with plus sign', instructions: 'Emails with + are rejected' });
check('queue bugfix → fix/ branch', bug.status === 201 && /^fix\/login-fails-with-plus-sign-[0-9a-f]{6}$/.test(bug.json.data.branchName), bug.json);
await call('POST', `/jobs/${bug.json.data.id}/cancel`);

console.log('\nProject profile');
check('profile is null before analysis', (await call('GET', `/projects/${ex.id}/profile`)).json?.data === null);
const prof = await call('POST', `/projects/${ex.id}/profile`, { summary: 'Express + React app', techStack: 'TypeScript, Express, React', testCommand: 'npm test', defaultBranch: 'main' });
check('agent saves profile → 201', prof.status === 201 && prof.json.data.testCommand === 'npm test', prof.json);
const profBad = await call('PUT', `/projects/${ex.id}/profile`, { summary: '' });
check('profile without summary → 400', profBad.status === 400);
const profEdit = await call('PUT', `/projects/${ex.id}/profile`, { summary: 'Express + React app (edited)', conventions: 'Use 2 spaces', testCommand: 'npm test' });
check('user edits profile', profEdit.json?.data?.summary.endsWith('(edited)') && profEdit.json.data.conventions === 'Use 2 spaces' && profEdit.json.data.techStack === null, profEdit.json);
const exCtx = await call('GET', `/projects/${ex.id}/context`);
check('context includes kind and profile', exCtx.json?.data?.project?.kind === 'EXISTING' && exCtx.json.data.profile?.summary.includes('edited'), exCtx.json?.data?.profile);
check('project detail includes profile', (await call('GET', `/projects/${ex.id}`)).json?.data?.profile?.testCommand === 'npm test');

console.log('\nEditable plan approval');
const planBody = (tasks) => ({ projectId: project.id, type: 'PLAN_APPROVAL', title: 'Approve plan', description: 'Plan', payload: { tasks } });
const badPlan = await call('POST', '/approvals', planBody([{ key: 'a', title: '' }]));
check('plan task without title → 400', badPlan.status === 400, badPlan.json);
const plan = await call('POST', '/approvals', planBody([
  { key: 'setup', title: 'Setup repo', priority: 'HIGH' },
  { key: 'api', title: 'Build API', dependsOnKeys: ['setup'], acceptanceCriteria: '- works' },
  { key: 'extra', title: 'Remove me', dependsOnKeys: ['api'] },
]));
check('structured plan accepted', plan.status === 201 && plan.json.data.payload.tasks.length === 3, plan.json);
const planId = plan.json.data.id;
const before = (await call('GET', `/tasks?projectId=${project.id}`)).json.data.length;
const emptyPlan = await call('POST', `/approvals/${planId}/respond`, { status: 'APPROVED', payload: { tasks: [] } });
check('approving an empty plan → 400', emptyPlan.status === 400, emptyPlan.json);
const cyclePlan = await call('POST', `/approvals/${planId}/respond`, { status: 'APPROVED', payload: { tasks: [{ key: 'a', title: 'A', dependsOnKeys: ['b'] }, { key: 'b', title: 'B', dependsOnKeys: ['a'] }] } });
check('approving a plan with a cycle → 400', cyclePlan.status === 400, cyclePlan.json);
check('failed approval leaves the request pending and creates no tasks', (await call('GET', `/approvals/${planId}`)).json.data.status === 'PENDING' && (await call('GET', `/tasks?projectId=${project.id}`)).json.data.length === before);
// The user edits the plan: drops "extra", renames "api", raises its priority.
const approvedPlan = await call('POST', `/approvals/${planId}/respond`, {
  status: 'APPROVED',
  response: 'Looks good',
  payload: { tasks: [{ key: 'setup', title: 'Setup repo', priority: 'HIGH' }, { key: 'api', title: 'Build REST API (edited)', priority: 'CRITICAL', dependsOnKeys: ['setup'] }] },
});
check('approve edited plan → 200', approvedPlan.status === 200 && approvedPlan.json.data.status === 'APPROVED', approvedPlan.json);
const planCreated = approvedPlan.json?.data?.payload?.createdTasks ?? [];
check('AIDMP created exactly the approved tasks', planCreated.length === 2 && planCreated.map((t) => t.key).sort().join() === 'api,setup', planCreated);
const planTasks = (await call('GET', `/tasks?projectId=${project.id}`)).json.data;
const apiTask = planTasks.find((t) => t.title === 'Build REST API (edited)');
check('edited title, priority and dependency were applied', apiTask?.priority === 'CRITICAL' && apiTask.dependencies.length === 1 && planTasks.length === before + 2 && !planTasks.some((t) => t.title === 'Remove me'), apiTask);
const waited = await call('GET', `/approvals/${planId}/wait?timeoutSec=1`);
check('wait returns the created tasks', waited.json?.data?.payload?.createdTasks?.length === 2);
const plan2 = await call('POST', '/approvals', planBody([{ key: 'x', title: 'Should not exist' }]));
await call('POST', `/approvals/${plan2.json.data.id}/respond`, { status: 'REJECTED', response: 'No' });
check('rejected plan creates nothing', (await call('GET', `/tasks?projectId=${project.id}`)).json.data.length === before + 2);
const legacy = await call('POST', '/approvals', { projectId: project.id, type: 'PLAN_APPROVAL', title: 'Text only plan', description: '1. a 2. b' });
const legacyOk = await call('POST', `/approvals/${legacy.json.data.id}/respond`, { status: 'APPROVED' });
check('text-only plan still approves (agent creates tasks)', legacyOk.status === 200 && legacyOk.json.data.status === 'APPROVED');
await call('DELETE', `/workers/${w2.json.data.id}`);
await call('DELETE', `/projects/${ex.id}`);

console.log('\nAgent settings, notes, skipped tasks');
const p3Res = await call('POST', '/projects', { name: `${unique} Control`, kind: 'EXISTING', gitRepoUrl: 'https://github.com/example/control' });
const p3 = p3Res.json.data;
const defaults = await call('GET', `/projects/${p3.id}/settings`);
check('default settings', defaults.json?.data?.autonomy === 'STANDARD' && defaults.json.data.maxFixAttempts === 2 && defaults.json.data.featureBranchPrefix === 'feature' && defaults.json.data.bugfixBranchPrefix === 'fix', defaults.json);
check('project detail includes settings', p3.settings?.autonomy === 'STANDARD', p3.settings);
check('retry limit above 5 → 400', (await call('PUT', `/projects/${p3.id}/settings`, { maxFixAttempts: 9 })).status === 400);
check('branch prefix with spaces → 400', (await call('PUT', `/projects/${p3.id}/settings`, { featureBranchPrefix: 'My Prefix!' })).status === 400);
check('base branch with ".." → 400', (await call('PUT', `/projects/${p3.id}/settings`, { baseBranch: 'a..b' })).status === 400);
check('invalid autonomy → 400', (await call('PUT', `/projects/${p3.id}/settings`, { autonomy: 'YOLO' })).status === 400);
const saved3 = await call('PUT', `/projects/${p3.id}/settings`, { autonomy: 'HANDS_OFF', maxFixAttempts: 3, featureBranchPrefix: 'Team/Feat', baseBranch: 'develop', guidelines: 'Use pnpm. Never touch /legacy.' });
check('save settings', saved3.status === 200 && saved3.json.data.autonomy === 'HANDS_OFF' && saved3.json.data.maxFixAttempts === 3 && saved3.json.data.featureBranchPrefix === 'team/feat' && saved3.json.data.baseBranch === 'develop' && saved3.json.data.bugfixBranchPrefix === 'fix', saved3.json);
const clearBase = await call('PUT', `/projects/${p3.id}/settings`, { baseBranch: '' });
check('empty base branch clears it', clearBase.json?.data?.baseBranch === null && clearBase.json.data.autonomy === 'HANDS_OFF', clearBase.json);
check('context carries settings and guidelines', (await call('GET', `/projects/${p3.id}/context`)).json?.data?.settings?.guidelines === 'Use pnpm. Never touch /legacy.');

const w3 = await call('POST', '/workers/register', { name: `${unique} P3`, workspacePath: '/tmp/ws-p3' });
const wid3 = w3.json.data.id;
const f3 = await call('POST', `/projects/${p3.id}/jobs`, { type: 'FEATURE', title: 'Add search', instructions: 'Full text search' });
check('branch uses the configured prefix', /^team\/feat\/add-search-[0-9a-f]{6}$/.test(f3.json?.data?.branchName), f3.json);
const claim3 = await callAs(wid3, 'GET', `/workers/${wid3}/next?timeoutSec=5`);
check('next_job carries the project settings', claim3.json?.data?.settings?.autonomy === 'HANDS_OFF' && claim3.json.data.settings.maxFixAttempts === 3, claim3.json?.data?.settings);
const jid3 = f3.json.data.id;

const t3a = await call('POST', '/tasks', { projectId: p3.id, title: 'Task A', status: 'TODO' });
const t3b = await call('POST', '/tasks', { projectId: p3.id, title: 'Task B', status: 'TODO' });
check('empty note → 400', (await call('POST', `/projects/${p3.id}/notes`, { body: '   ' })).status === 400);
check('note on a task of another project → 400', (await call('POST', `/projects/${p3.id}/notes`, { body: 'x', taskId: t2.json.data.id })).status === 400);
const n1 = await call('POST', `/projects/${p3.id}/notes`, { body: 'Please use the existing logger' });
const n2 = await call('POST', `/projects/${p3.id}/notes`, { body: 'Retry this one, the env var is now set', taskId: t3a.json.data.id });
check('user notes created (project and task)', n1.status === 201 && n1.json.data.authorType === 'USER' && n1.json.data.deliveredAt === null && n2.json.data.task?.number === t3a.json.data.number, [n1.json, n2.json]);
const cpN = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
check('checkpoint delivers the new notes', cpN.json?.data?.action === 'continue' && cpN.json.data.newNotes?.length === 2 && cpN.json.data.newNotes[1].taskNumber === t3a.json.data.number && cpN.json.data.settings?.autonomy === 'HANDS_OFF', cpN.json);
const cpN2 = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
check('delivered notes are not delivered twice', cpN2.json?.data?.newNotes?.length === 0, cpN2.json);
const thread = await call('GET', `/projects/${p3.id}/notes`);
check('thread lists notes with deliveredAt set', thread.json?.data?.length === 2 && thread.json.data.every((n) => n.deliveredAt), thread.json);
check('thread filtered by task', (await call('GET', `/projects/${p3.id}/notes?taskId=${t3a.json.data.id}`)).json?.data?.length === 1);
const agentNote = await callAs(wid3, 'POST', `/projects/${p3.id}/notes/agent`, { body: 'Done, using the logger', taskId: t3a.json.data.id, actorName: 'Kiro' });
check('agent reply note → 201 AGENT', agentNote.status === 201 && agentNote.json.data.authorType === 'AGENT' && agentNote.json.data.authorName === 'Kiro', agentNote.json);
const cpN3 = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
check('agent notes are not delivered back to the agent', cpN3.json?.data?.newNotes?.length === 0, cpN3.json);

// Notes written while the job is paused wait until it resumes.
await call('POST', `/jobs/${jid3}/pause`);
const cpPause = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
await call('POST', `/projects/${p3.id}/notes`, { body: 'Wait, also add a test' });
const cpPause2 = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
check('notes are held back while paused', cpPause.json?.data?.action === 'paused' && cpPause2.json?.data?.action === 'paused' && !cpPause2.json.data.newNotes);
await call('POST', `/jobs/${jid3}/resume`);
const cpResume = await callAs(wid3, 'GET', `/jobs/${jid3}/checkpoint?timeoutSec=1`);
check('held note is delivered after resume', cpResume.json?.data?.newNotes?.length === 1 && cpResume.json.data.newNotes[0].body === 'Wait, also add a test', cpResume.json);

// Skipping a task.
const skip = await call('PATCH', `/tasks/${t3b.json.data.id}`, { status: 'SKIPPED' });
check('task can be skipped', skip.status === 200 && skip.json.data.status === 'SKIPPED', skip.json);
await call('PATCH', `/tasks/${t3a.json.data.id}`, { status: 'DONE' });
const p3After = await call('GET', `/projects/${p3.id}`);
check('skipped tasks do not count towards progress', p3After.json?.data?.taskCount === 1 && p3After.json.data.progress === 100 && p3After.json.data.taskBreakdown.SKIPPED === 1, p3After.json?.data);
const dashP3 = await call('GET', `/dashboard/stats?projectId=${p3.id}`);
check('dashboard progress ignores skipped tasks', dashP3.json?.data?.projectProgress?.[0]?.progress === 100 && dashP3.json.data.taskStatusBreakdown.SKIPPED === 1, dashP3.json?.data?.projectProgress);
const retry = await call('PATCH', `/tasks/${t3b.json.data.id}`, { status: 'TODO' });
check('skipped task can be retried (back to TODO)', retry.json?.data?.status === 'TODO');
const acts = await call('GET', `/projects/${p3.id}/activities?limit=3`);
check('activities respect ?limit', acts.status === 200 && acts.json.data.length === 3, acts.json?.data?.length);

await callAs(wid3, 'POST', `/jobs/${jid3}/complete`, { status: 'COMPLETED', summary: 'ok' });
await call('DELETE', `/workers/${wid3}`);
await call('DELETE', `/projects/${p3.id}`);

console.log('\nReliability: heartbeat, attempts, time limit, recent decisions');
const hbW = await call('POST', '/workers/register', { name: `${unique} HB`, workspacePath: '/tmp/ws-hb', heartbeatSec: 30 });
check('register with heartbeatSec', hbW.status === 201, hbW.json);
const hbBad = await call('POST', '/workers/register', { name: `${unique} HB2`, heartbeatSec: 0 });
check('heartbeatSec of 0 → 400', hbBad.status === 400);
const beat = await call('POST', `/workers/${hbW.json.data.id}/heartbeat`);
check('POST /workers/:id/heartbeat → 200', beat.status === 200 && beat.json.data.ok === true, beat.json);
check('heartbeat for an unknown worker → 404 (the plugin registers again)', (await call('POST', '/workers/00000000-0000-0000-0000-000000000000/heartbeat')).status === 404);

check('run limit of 0 → 400', (await call('PUT', `/projects/${project.id}/settings`, { maxRunMinutes: 0 })).status === 400);
check('run limit above 24 h → 400', (await call('PUT', `/projects/${project.id}/settings`, { maxRunMinutes: 1441 })).status === 400);
check('run limit saved', (await call('PUT', `/projects/${project.id}/settings`, { maxRunMinutes: 90 })).json?.data?.maxRunMinutes === 90);
check('empty run limit clears it', (await call('PUT', `/projects/${project.id}/settings`, { maxRunMinutes: '' })).json?.data?.maxRunMinutes === null);

const hbJob = await call('POST', `/projects/${project.id}/jobs`, {});
const hbClaim = await callAs(hbW.json.data.id, 'GET', `/workers/${hbW.json.data.id}/next?timeoutSec=5`);
check('first pickup is attempt 1 with no recovery note', hbClaim.json?.data?.job?.attempt === 1 && hbClaim.json.data.job.maxAttempts === 3 && hbClaim.json.data.job.recoveryNote === null, hbClaim.json?.data?.job);
await call('POST', `/jobs/${hbJob.json.data.id}/pause`);
await callAs(hbW.json.data.id, 'GET', `/jobs/${hbJob.json.data.id}/checkpoint?timeoutSec=1`);
const hbPaused = await call('GET', `/jobs/${hbJob.json.data.id}`);
check('user pause records its reason; job shows attempts', hbPaused.json?.data?.pauseReason === 'USER' && hbPaused.json.data.attempts === 1 && hbPaused.json.data.maxAttempts === 3, hbPaused.json?.data);
const hbRes = await call('POST', `/jobs/${hbJob.json.data.id}/resume`);
check('resume clears the pause reason', hbRes.json?.data?.pauseReason === null && hbRes.json.data.status === 'RUNNING', hbRes.json?.data);
check('requeue refused while the session is online → 409', (await call('POST', `/jobs/${hbJob.json.data.id}/requeue`)).status === 409);

const decision = await call('POST', '/approvals', { projectId: project.id, type: 'DECISION', title: 'Which logger?', options: ['pino', 'winston'] });
await call('POST', `/approvals/${decision.json.data.id}/respond`, { status: 'ANSWERED', choice: 'pino' });
const ctxD = await call('GET', `/projects/${project.id}/context`);
check('context lists recent decisions for a resumed session', ctxD.json?.data?.recentDecisions?.some((d) => d.title === 'Which logger?' && d.choice === 'pino'), ctxD.json?.data?.recentDecisions);
await callAs(hbW.json.data.id, 'POST', `/jobs/${hbJob.json.data.id}/complete`, { status: 'COMPLETED' });
await call('DELETE', `/workers/${hbW.json.data.id}`);

console.log('\nParallel sessions: pinning and queue order');
const pa = (await call('POST', '/projects', { name: `${unique} ParA`, kind: 'EXISTING', gitRepoUrl: 'https://github.com/example/par-a' })).json.data;
const pb = (await call('POST', '/projects', { name: `${unique} ParB`, kind: 'EXISTING', gitRepoUrl: 'https://github.com/example/par-b' })).json.data;
const jobA = (await call('POST', `/projects/${pa.id}/jobs`, { type: 'ANALYZE_REPO' })).json.data;
const jobB = (await call('POST', `/projects/${pb.id}/jobs`, { type: 'ANALYZE_REPO' })).json.data;

const q1 = await call('GET', '/queue');
const mine = (q1.json?.data ?? []).filter((i) => i.job.id === jobA.id || i.job.id === jobB.id);
check('GET /queue lists waiting jobs in order with positions', q1.status === 200 && mine.length === 2 && mine[0].job.id === jobA.id && mine[0].position < mine[1].position, q1.json);
check('queue says no session can take them yet', mine.every((i) => typeof i.eligibleSessions === 'number'));

check('priority must be NORMAL or HIGH → 400', (await call('POST', `/jobs/${jobB.id}/priority`, { priority: 'URGENT' })).status === 400);
const hi = await call('POST', `/jobs/${jobB.id}/priority`, { priority: 'HIGH' });
check('move a queued job to the front', hi.status === 200 && hi.json.data.priority === 'HIGH', hi.json);
const q2 = (await call('GET', '/queue')).json.data;
check('HIGH priority comes before older NORMAL jobs', q2.findIndex((i) => i.job.id === jobB.id) < q2.findIndex((i) => i.job.id === jobA.id), q2.map((i) => [i.position, i.job.priority]));

// A free session takes the HIGH job first.
const free = (await call('POST', '/workers/register', { name: `${unique} Free`, workspacePath: '/tmp/free' })).json.data;
const pickFirst = await callAs(free.id, 'GET', `/workers/${free.id}/next?timeoutSec=5&projectId=${pb.id}`);
check('(project filter) takes the matching job', pickFirst.json?.data?.job?.id === jobB.id);
check('only a queued job can be reprioritised → 409', (await call('POST', `/jobs/${jobB.id}/priority`, { priority: 'NORMAL' })).status === 409);
await callAs(free.id, 'POST', `/jobs/${jobB.id}/complete`, { status: 'COMPLETED' });

// A session pinned to a project ignores other projects' jobs, even when asked for anything.
const pin = (await call('POST', '/workers/register', { name: `${unique} Pinned`, workspacePath: '/tmp/pinned', projectId: pb.id })).json.data;
check('register pinned to a project', pin.projectId === pb.id && pin.project?.name === `${unique} ParB`, pin);
check('pin to an unknown project → 400', (await call('POST', '/workers/register', { name: `${unique} Bad`, projectId: '00000000-0000-0000-0000-000000000000' })).status === 400);
const pinnedNext = await callAs(pin.id, 'GET', `/workers/${pin.id}/next?timeoutSec=1`);
check('a pinned session does not take another project’s job', pinnedNext.json?.data?.job === null, pinnedNext.json);
const jobB2 = (await call('POST', `/projects/${pb.id}/jobs`, { type: 'ANALYZE_REPO' })).json.data;
const pinnedNext2 = await callAs(pin.id, 'GET', `/workers/${pin.id}/next?timeoutSec=5`);
check('…but takes its own project’s job', pinnedNext2.json?.data?.job?.id === jobB2.id, pinnedNext2.json);
await callAs(pin.id, 'POST', `/jobs/${jobB2.id}/complete`, { status: 'COMPLETED' });
check('re-registering without a project keeps the pin', (await call('POST', '/workers/register', { name: `${unique} Pinned`, workspacePath: '/tmp/pinned' })).json?.data?.projectId === pb.id);

// Pinning from the UI.
const unpinned = await call('PATCH', `/workers/${pin.id}`, { projectId: null });
check('UI frees a pinned session', unpinned.status === 200 && unpinned.json.data.projectId === null, unpinned.json);
const repinned = await call('PATCH', `/workers/${pin.id}`, { projectId: pa.id });
check('UI pins a session to a project', repinned.json?.data?.projectId === pa.id && repinned.json.data.project?.id === pa.id, repinned.json);
check('pinning to an unknown project → 400', (await call('PATCH', `/workers/${pin.id}`, { projectId: '00000000-0000-0000-0000-000000000000' })).status === 400);
// A long-poll that is already waiting sees a pin set in the UI.
await call('PATCH', `/workers/${pin.id}`, { projectId: pb.id });
const waitingPinned = callAs(pin.id, 'GET', `/workers/${pin.id}/next?timeoutSec=15`);
await new Promise((r) => setTimeout(r, 600));
await call('PATCH', `/workers/${pin.id}`, { projectId: pa.id });
const q3 = (await call('GET', '/queue')).json.data;
check('queue counts an idle pinned session only for its project', q3.every((i) => i.job.id !== jobA.id || i.eligibleSessions >= 1), q3.map((i) => [i.job.project.name, i.eligibleSessions]));
const gotA = await waitingPinned;
check('a waiting long-poll follows a pin changed in the UI', gotA.json?.data?.job?.id === jobA.id, gotA.json);
await callAs(pin.id, 'POST', `/jobs/${jobA.id}/complete`, { status: 'COMPLETED' });
await call('DELETE', `/workers/${pin.id}`);
await call('DELETE', `/workers/${free.id}`);
await call('DELETE', `/projects/${pa.id}`);
await call('DELETE', `/projects/${pb.id}`);

console.log('\nCleanup');
check('DELETE /tasks/:id 204', (await call('DELETE', `/tasks/${t1.json.data.id}`)).status === 204);
const t2After = await call('GET', `/tasks/${t2.json.data.id}`);
check('dependency removed after delete', t2After.json?.data?.dependencies?.length === 0, t2After.json);
check('DELETE /tasks/:id missing → 404', (await call('DELETE', `/tasks/${t1.json.data.id}`)).status === 404);
check('DELETE /agents/:id 204', (await call('DELETE', `/agents/${agent.json.data.id}`)).status === 204);
check('DELETE /projects/:id 204', (await call('DELETE', `/projects/${project.id}`)).status === 204);
check('GET deleted project → 404', (await call('GET', `/projects/${project.id}`)).status === 404);
check('cascade: task gone', (await call('GET', `/tasks/${t2.json.data.id}`)).status === 404);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
