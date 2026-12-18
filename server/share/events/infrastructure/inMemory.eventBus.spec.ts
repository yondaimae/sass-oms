import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InMemoryEventBus} from './inMemory.eventBus';
import {DomainEvent} from '../domain/domainEvent';
import {IEventHandler} from '../domain/eventHandler.interface';

class OrderPlacedEvent extends DomainEvent {
    readonly eventName = 'OrderPlaced';
    constructor(public readonly orderId: string) {
        super();
    }
}

class PaymentFailedEvent extends DomainEvent {
    readonly eventName = 'PaymentFailed';
}

describe('InMemoryEventBus', () => {
    let bus: InMemoryEventBus;

    beforeEach(() => {
        bus = new InMemoryEventBus();
    });

    it('calls handler when subscribed event is published', async () => {
        const handler: IEventHandler<OrderPlacedEvent> = {handle: vi.fn()};
        bus.subscribe('OrderPlaced', handler);

        const event = new OrderPlacedEvent('order-1');
        await bus.publish(event);

        expect(handler.handle).toHaveBeenCalledOnce();
        expect(handler.handle).toHaveBeenCalledWith(event);
    });

    it('calls multiple handlers in registration order', async () => {
        const calls: number[] = [];
        const h1: IEventHandler = {handle: vi.fn(async () => { calls.push(1); })};
        const h2: IEventHandler = {handle: vi.fn(async () => { calls.push(2); })};
        bus.subscribe('OrderPlaced', h1);
        bus.subscribe('OrderPlaced', h2);

        await bus.publish(new OrderPlacedEvent('order-2'));

        expect(calls).toEqual([1, 2]);
    });

    it('does not call handler for a different event', async () => {
        const handler: IEventHandler<OrderPlacedEvent> = {handle: vi.fn()};
        bus.subscribe('OrderPlaced', handler);

        await bus.publish(new PaymentFailedEvent());

        expect(handler.handle).not.toHaveBeenCalled();
    });

    it('does not call handler after unsubscribe', async () => {
        const handler: IEventHandler<OrderPlacedEvent> = {handle: vi.fn()};
        bus.subscribe('OrderPlaced', handler);
        bus.unsubscribe('OrderPlaced', handler);

        await bus.publish(new OrderPlacedEvent('order-3'));

        expect(handler.handle).not.toHaveBeenCalled();
    });

    it('publishes to no handlers without throwing', async () => {
        await expect(bus.publish(new OrderPlacedEvent('order-4'))).resolves.toBeUndefined();
    });

    it('propagates error thrown by a handler', async () => {
        const handler: IEventHandler<OrderPlacedEvent> = {
            handle: vi.fn().mockRejectedValueOnce(new Error('handler error')),
        };
        bus.subscribe('OrderPlaced', handler);

        await expect(bus.publish(new OrderPlacedEvent('order-5'))).rejects.toThrow('handler error');
    });
});
