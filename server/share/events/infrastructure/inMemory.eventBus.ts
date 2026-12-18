import {DomainEvent} from '../domain/domainEvent';
import {IEventBus} from '../domain/eventBus.interface';
import {IEventHandler} from '../domain/eventHandler.interface';

export class InMemoryEventBus implements IEventBus {
    private readonly handlers = new Map<string, IEventHandler[]>();

    subscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void {
        if (!this.handlers.has(eventName)) {
            this.handlers.set(eventName, []);
        }
        this.handlers.get(eventName)!.push(handler as IEventHandler);
    }

    async publish<T extends DomainEvent>(event: T): Promise<void> {
        const handlers = this.handlers.get(event.eventName) ?? [];
        for (const handler of handlers) {
            await handler.handle(event);
        }
    }

    unsubscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void {
        const list = this.handlers.get(eventName);
        if (!list) return;
        const idx = list.indexOf(handler as IEventHandler);
        if (idx !== -1) list.splice(idx, 1);
    }
}
