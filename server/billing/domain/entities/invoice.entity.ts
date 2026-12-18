import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";

export type BillStatus = 'DRAFT' | 'PUBLISHED' | 'PAID';

export interface InvoiceProps {
    id?: string;
    billingCycleId?: string;
    roomId: string;
    grandTotal: number;
    status: BillStatus;
    items?: InvoiceItemProps[];
    actorId?: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class InvoiceEntity {
    constructor(private props: InvoiceProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get billingCycleId() {
        return this.props.billingCycleId;
    }

    get roomId() {
        return this.props.roomId;
    }

    get grandTotal() {
        return this.props.grandTotal;
    }

    get status() {
        return this.props.status;
    }

    get items() {
        return this.props.items;
    }

    get actorId() {
        return this.props.actorId;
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

    public static create(props: InvoiceProps): InvoiceEntity {
        return new InvoiceEntity({...props});
    }

    public toJSON(): InvoiceProps {
        return {...this.props};
    }
}
