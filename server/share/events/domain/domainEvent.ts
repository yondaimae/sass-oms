export abstract class DomainEvent {
    abstract readonly eventName: string;
    readonly occurredAt: Date;

    constructor() {
        this.occurredAt = new Date();
    }
}
