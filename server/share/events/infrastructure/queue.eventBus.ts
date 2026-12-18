import {DomainEvent} from '../domain/domainEvent';
import {IEventBus} from '../domain/eventBus.interface';
import {IEventHandler} from '../domain/eventHandler.interface';

/**
 * Plug-in point for any queue broker (BullMQ, RabbitMQ, SQS, etc.).
 *
 * Swap strategy:
 *   1. Install your broker SDK (e.g. `pnpm add bullmq`)
 *   2. Replace the TODO blocks below with real enqueue / worker calls
 *   3. Set EVENT_BUS_DRIVER=queue in your env — no other code changes needed
 *
 * Consumer note: `subscribe` must be called from a long-running worker process,
 * not from a Next.js server action (which is stateless per-request).
 */
export class QueueEventBus implements IEventBus {
    private readonly handlers = new Map<string, IEventHandler[]>();

    subscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void {
        if (!this.handlers.has(eventName)) {
            this.handlers.set(eventName, []);
        }
        this.handlers.get(eventName)!.push(handler as IEventHandler);

        // TODO: create a queue consumer / worker for `eventName` that
        //       calls all handlers registered above when a job arrives.
        //
        // BullMQ example:
        //   new Worker(eventName, async (job) => {
        //       const list = this.handlers.get(eventName) ?? [];
        //       for (const h of list) await h.handle(job.data as T);
        //   }, { connection });
    }

    async publish<T extends DomainEvent>(_event: T): Promise<void> {
        // TODO: enqueue the event to your broker instead of dispatching locally.
        //
        // BullMQ example:
        //   const queue = new Queue(event.eventName, { connection });
        //   await queue.add(event.eventName, event);
        throw new Error(
            `QueueEventBus.publish: broker not configured. ` +
            `Implement the TODO in queue.eventBus.ts or set EVENT_BUS_DRIVER=memory.`
        );
    }

    unsubscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void {
        const list = this.handlers.get(eventName);
        if (!list) return;
        const idx = list.indexOf(handler as IEventHandler);
        if (idx !== -1) list.splice(idx, 1);

        // TODO: stop/remove the consumer for `eventName` if no handlers remain.
    }
}
