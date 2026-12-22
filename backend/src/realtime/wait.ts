import type { RealtimeEvent } from '@aidmp/shared';
import { eventBus } from './event-bus';

/**
 * Resolves when an event matching `match` is published, after `timeoutMs`, or when `signal` aborts
 * (client disconnected), whichever comes first. Used by long-poll endpoints.
 */
export function waitForEvent(match: (e: RealtimeEvent) => boolean, timeoutMs: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal.aborted || timeoutMs <= 0) return resolve();
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    const unsubscribe = eventBus.subscribe((e) => match(e) && done());
    signal.addEventListener('abort', done);
  });
}
