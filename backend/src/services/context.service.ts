import { prisma } from '../lib/prisma';
import { listApprovals } from './approval.service';
import { getProject } from './project.service';
import { listTasks } from './task.service';

/**
 * One-call snapshot an agent needs to plan or resume work: project metadata, SOW documents,
 * current tasks (with dependencies) and open approval requests.
 */
export async function getProjectContext(projectId: string) {
  const project = await getProject(projectId);
  const [tasks, pendingApprovals, answered] = await Promise.all([
    listTasks({ projectId }),
    listApprovals({ projectId, status: 'PENDING' }),
    // Decisions the user made recently. A session that was away (or crashed) can see answers it never received.
    prisma.approvalRequest.findMany({
      where: { projectId, status: { in: ['APPROVED', 'REJECTED', 'ANSWERED'] }, respondedAt: { gt: new Date(Date.now() - 24 * 3600_000) } },
      orderBy: { respondedAt: 'desc' },
      take: 10,
      select: { id: true, type: true, title: true, status: true, choice: true, response: true, respondedAt: true },
    }),
  ]);
  return {
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      kind: project.kind,
      status: project.status,
      gitRepoUrl: project.gitRepoUrl,
      startDate: project.startDate,
      expectedEndDate: project.expectedEndDate,
      progress: project.progress,
      taskBreakdown: project.taskBreakdown,
    },
    kind: project.kind,
    profile: project.profile,
    settings: project.settings,
    documents: project.documents,
    tasks: tasks.map((t) => ({
      id: t.id,
      number: t.number,
      title: t.title,
      status: t.status,
      priority: t.priority,
      assignee: t.assignee,
      dueDate: t.dueDate,
      description: t.description,
      acceptanceCriteria: t.acceptanceCriteria,
      dependsOn: t.dependencies.map((d) => ({ id: d.id, number: d.number, status: d.status })),
    })),
    recentDecisions: answered,
    pendingApprovals: pendingApprovals.map((a) => ({ id: a.id, type: a.type, title: a.title, taskId: a.taskId, createdAt: a.createdAt })),
  };
}
