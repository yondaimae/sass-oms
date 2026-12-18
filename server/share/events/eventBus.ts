import {IEventBus} from './domain/eventBus.interface';
import {createEventBus} from './eventBus.factory';

const g = globalThis as typeof globalThis & {__eventBus?: IEventBus};

export const eventBus: IEventBus = g.__eventBus ?? createEventBus();

if (process.env.NODE_ENV !== 'production') {
    g.__eventBus = eventBus;
}
