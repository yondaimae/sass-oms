export interface RoomSubscriptionProps {
    id?: string;
    roomId: string;
    workSpaceId?: string;
    name: string;
    amount: number;
    isActive: boolean;
    reason?: string;
    referenceId?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class RoomSubscriptionEntity {
    constructor(private props: RoomSubscriptionProps) {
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

    get name() {
        return this.props.name;
    }

    get amount() {
        return this.props.amount;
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

    get createdAt() {
        return this.props.createdAt;
    }

    get updatedAt() {
        return this.props.updatedAt;
    }

    get deletedAt() {
        return this.props.deletedAt;
    }

    public static create(props: RoomSubscriptionProps): RoomSubscriptionEntity {
        return new RoomSubscriptionEntity({...props});
    }

    public toJSON(): RoomSubscriptionProps {
        return {...this.props};
    }
}
