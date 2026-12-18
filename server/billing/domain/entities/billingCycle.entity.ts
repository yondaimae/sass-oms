import {BillStatus, InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";

export interface BillingCycleProps {
    id?: string;
    workSpaceId?: string;
    startDate: Date;
    endDate: Date;
    dueDate: Date;
    cycleMonth: number;
    cycleYear: number;
    status: BillStatus;
    totalAmount?: number;
    invoices?: InvoiceProps[];
    actorId?: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class BillingCycleEntity {
    constructor(private props: BillingCycleProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get startDate() {
        return this.props.startDate;
    }

    get endDate() {
        return this.props.endDate;
    }

    get cycleMonth() {
        return this.props.cycleMonth;
    }

    get cycleYear() {
        return this.props.cycleYear;
    }

    get dueDate() {
        return this.props.dueDate;
    }

    get status() {
        return this.props.status;
    }

    get totalAmount() {
        return this.props.totalAmount;
    }

    get invoices() {
        return this.props.invoices;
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

    public static create(props: BillingCycleProps): BillingCycleEntity {
        return new BillingCycleEntity({...props});
    }

    public toJSON(): BillingCycleProps {
        return {...this.props};
    }
}
