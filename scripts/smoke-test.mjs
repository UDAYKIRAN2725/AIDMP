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
  const res = await fetch(BASE + path, {
    method,
    headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json, headers: res.headers, text };
}

function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
}

function pdfBlob() {
  return new Blob(['%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], { type: 'application/pdf' });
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
