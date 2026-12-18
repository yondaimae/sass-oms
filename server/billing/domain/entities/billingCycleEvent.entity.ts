// เก็บสรุปสั้นๆ ของ action นั้น (ไม่ใช่ before/after diff — ดู docs/feature/billing/billing-audit-trial.md)
// ปัจจุบันมีแค่ INVOICE_ITEM_REVISE ที่ populate ฟิลด์นี้; action อื่นเป็น null ได้
export interface InvoiceItemReviseMetadata {
    reason: string;
    updatedCount: number;
    deletedCount: number;
    createdCount: number;
}

export interface BillingCycleEventProps {
    id: string;
    action: string;
    billingCycleId: string;
    invoiceId: string | null;
    roomNumber: string | null;
    actorId: string | null;
    actorName: string | null;
    metadata: Record<string, unknown> | null;
    createdAt: Date;
}

export class BillingCycleEventEntity {
    constructor(private props: BillingCycleEventProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get action() {
        return this.props.action;
    }

    get billingCycleId() {
        return this.props.billingCycleId;
    }

    get invoiceId() {
        return this.props.invoiceId;
    }

    get roomNumber() {
        return this.props.roomNumber;
    }

    get actorId() {
        return this.props.actorId;
    }

    get actorName() {
        return this.props.actorName;
    }

    get metadata() {
        return this.props.metadata;
    }

    get createdAt() {
        return this.props.createdAt;
    }

    public static create(props: BillingCycleEventProps): BillingCycleEventEntity {
        return new BillingCycleEventEntity({...props});
    }

    public toJSON(): BillingCycleEventProps {
        return {...this.props};
    }
}
