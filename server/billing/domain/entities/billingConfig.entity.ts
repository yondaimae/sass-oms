export type InvoiceOrientationType = 'PORTRAIT' | 'LANDSCAPE';

export interface BillingConfigProps {
    id?: string;
    workSpaceId?: string;
    cutoffDay: number;
    // presentation setting ล้วนๆ ไม่ผูกกับการคำนวณบิล — undefined = ยังไม่เคยตั้งค่า, getter จะ default เป็น
    // 'PORTRAIT' ให้ (ดู docs/feature/billing/config-invoice.md Rule A)
    invoiceOrientation?: InvoiceOrientationType;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class BillingConfigEntity {

    constructor(private props: BillingConfigProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get cutoffDay() {
        return this.props.cutoffDay;
    }

    get invoiceOrientation(): InvoiceOrientationType {
        return this.props.invoiceOrientation ?? 'PORTRAIT';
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

    public static create(props: Omit<BillingConfigProps, 'createdAt' | 'updatedAt'>): BillingConfigEntity {
        return new BillingConfigEntity({...props});
    }

    public toJSON(): BillingConfigProps {
        return {...this.props};
    }
}
