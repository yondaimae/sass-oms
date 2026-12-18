import {IEventBus} from './domain/eventBus.interface';
import {InMemoryEventBus} from './infrastructure/inMemory.eventBus';
import {QueueEventBus} from './infrastructure/queue.eventBus';

type EventBusDriver = 'memory' | 'queue';

export function createEventBus(): IEventBus {
    const driver = (process.env.EVENT_BUS_DRIVER ?? 'memory') as EventBusDriver;

    if (driver === 'queue') {
        return new QueueEventBus();
    }

    return new InMemoryEventBus();
}
