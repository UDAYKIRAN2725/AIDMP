import { EventEmitter } from 'node:events';
import type { RealtimeEvent } from '@aidmp/shared';

/**
 * In-process event bus. Services publish domain events here (task.updated, agent.status_changed, ...).
 * A future WebSocket gateway (e.g. `ws` or socket.io attached to the HTTP server in server.ts)
 * subscribes with `eventBus.subscribe` and fans events out to connected clients.
 */
class EventBus {
  private emitter = new EventEmitter();

  publish<T>(type: string, payload: T, projectId?: string) {
    const event: RealtimeEvent<T> = { type, payload, projectId, at: new Date().toISOString() };
    this.emitter.emit('event', event);
  }

  subscribe(handler: (event: RealtimeEvent) => void) {
    this.emitter.on('event', handler);
    return () => this.emitter.off('event', handler);
  }
}

export const eventBus = new EventBus();
