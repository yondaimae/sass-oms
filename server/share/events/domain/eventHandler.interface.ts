import {DomainEvent} from './domainEvent';

export interface IEventHandler<T extends DomainEvent = DomainEvent> {
    handle(event: T): Promise<void> | void;
}
