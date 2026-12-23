import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, CheckCheck, Send, User } from 'lucide-react';
import { notesApi } from '../api/endpoints';
import { Button } from './ui/Button';
import { useToast } from './ui/Toast';
import { cn, timeAgo } from '../lib/format';

/**
 * Notes between you and the agent. A note you write is delivered to the agent at its next checkpoint,
 * so you can steer a running job without typing in Kiro. Pass `taskId` for a task thread, or omit it for the project.
 */
export function NotesThread({ projectId, taskId, placeholder, compact }: { projectId: string; taskId?: string; placeholder?: string; compact?: boolean }) {
  const [body, setBody] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const key = ['notes', projectId, taskId ?? 'project'];

  const { data } = useQuery({ queryKey: key, queryFn: () => notesApi.list(projectId, taskId), refetchInterval: 4_000 });
  const send = useMutation({
    mutationFn: () => notesApi.create(projectId, { body: body.trim(), taskId }),
    onSuccess: () => {
      setBody('');
      qc.invalidateQueries({ queryKey: ['notes', projectId] });
      qc.invalidateQueries({ queryKey: ['project-activity', projectId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const notes = (taskId ? data : data?.filter((n) => !n.taskId))?.slice(compact ? -3 : undefined) ?? [];

  return (
    <div className="space-y-3">
      {notes.length > 0 && (
        <div className={cn('space-y-2 overflow-y-auto', compact ? 'max-h-40' : 'max-h-64')}>
          {notes.map((n) => {
            const mine = n.authorType === 'USER';
            return (
              <div key={n.id} className={cn('rounded-md border px-3 py-2 text-xs', mine ? 'border-line bg-surface-2' : 'border-accent/30 bg-accent-muted')}>
                <div className="mb-1 flex items-center gap-1.5 text-2xs text-zinc-500">
                  {mine ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                  <span className="font-medium text-zinc-300">{n.authorName}</span>
                  <span>{timeAgo(n.createdAt)}</span>
                  {n.task && !taskId && <span className="font-mono">#{n.task.number}</span>}
                  {mine && (
                    <span className="ml-auto inline-flex items-center gap-1" title={n.deliveredAt ? 'The agent has received this note' : 'The agent receives this at its next checkpoint'}>
                      {n.deliveredAt ? <CheckCheck className="h-3 w-3 text-emerald-400" /> : <Check className="h-3 w-3" />}
                      {n.deliveredAt ? 'received' : 'waiting'}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-zinc-200">{n.body}</p>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) send.mutate();
          }}
          placeholder={placeholder ?? 'Write a note for the agent…'}
          maxLength={4000}
          aria-label="Note for the agent"
          className="input min-h-[40px] flex-1 py-2 text-xs"
          rows={compact ? 1 : 2}
        />
        <Button variant="secondary" size="sm" className="self-end" loading={send.isPending} disabled={!body.trim()} onClick={() => send.mutate()} aria-label="Send note">
          <Send className="h-3.5 w-3.5" /> Send
        </Button>
      </div>
    </div>
  );
}
