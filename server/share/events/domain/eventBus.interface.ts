import {DomainEvent} from './domainEvent';
import {IEventHandler} from './eventHandler.interface';

export interface IEventBus {
    subscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void;
    publish<T extends DomainEvent>(event: T): Promise<void>;
    unsubscribe<T extends DomainEvent>(eventName: string, handler: IEventHandler<T>): void;
}
