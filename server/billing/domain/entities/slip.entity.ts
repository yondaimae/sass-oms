export interface SlipProps {
    id?: string;
    invoiceId: string;
    amount: number;
    paymentDate: Date;
    slipUrl: string;
    note?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class SlipEntity {
    constructor(private props: SlipProps) {}

    get id() { return this.props.id; }
    get invoiceId() { return this.props.invoiceId; }
    get amount() { return this.props.amount; }
    get paymentDate() { return this.props.paymentDate; }
    get slipUrl() { return this.props.slipUrl; }
    get note() { return this.props.note; }
    get createdAt() { return this.props.createdAt; }
    get updatedAt() { return this.props.updatedAt; }
    get deletedAt() { return this.props.deletedAt; }

    public static create(props: SlipProps): SlipEntity {
        return new SlipEntity({...props});
    }

    public toJSON(): SlipProps {
        return {...this.props};
    }
}
