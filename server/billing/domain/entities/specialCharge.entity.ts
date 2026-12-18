export interface SpecialChargeProps {
    id?: string;
    roomId: string;
    workSpaceId?: string;
    description: string;
    amount: number;
    isPaid: boolean;
    isActive?: boolean;
    reason?: string;
    referenceId?: string | null;
    occurredAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class SpecialChargeEntity {
    constructor(private props: SpecialChargeProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get roomId() {
        return this.props.roomId;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get description() {
        return this.props.description;
    }

    get amount() {
        return this.props.amount;
    }

    get isPaid() {
        return this.props.isPaid;
    }

    get isActive() {
        return this.props.isActive;
    }

    get reason() {
        return this.props.reason;
    }

    get referenceId() {
        return this.props.referenceId;
    }

    get occurredAt() {
        return this.props.occurredAt;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    get updatedAt() {
        return this.props.updatedAt;
    }

    get deletedAt() {
        return this.props.deletedAt;
    }

    public static create(props: SpecialChargeProps): SpecialChargeEntity {
        return new SpecialChargeEntity({...props});
    }

    public toJSON(): SpecialChargeProps {
        return {...this.props};
    }
}
