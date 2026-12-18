export type AdjustmentType = 'DISCOUNT' | 'SURCHARGE';

export interface AdjustmentProps {
    id?: string;
    roomId: string;
    workSpaceId?: string;
    name: string;
    amount: number;
    type: AdjustmentType;
    startMonth: string;
    endMonth: string;
    isActive?: boolean;
    reason?: string;
    referenceId?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class AdjustmentEntity {
    constructor(private props: AdjustmentProps) {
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

    get type() {
        return this.props.type;
    }

    get startMonth() {
        return this.props.startMonth;
    }

    get endMonth() {
        return this.props.endMonth;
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

    public static create(props: AdjustmentProps): AdjustmentEntity {
        return new AdjustmentEntity({...props});
    }

    public toJSON(): AdjustmentProps {
        return {...this.props};
    }
}
