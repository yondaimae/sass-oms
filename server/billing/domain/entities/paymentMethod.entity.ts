export type PaymentMethodChannelType = 'PROMPTPAY_QR' | 'BANK_TRANSFER';

export interface PaymentMethodProps {
    id?: string;
    workSpaceId?: string;
    type: PaymentMethodChannelType;
    label: string;
    qrImageUrl?: string | null;
    qrImagePath?: string | null;
    qrImageBucket?: string | null;
    promptPayId?: string | null;
    qrPayload?: string | null;
    bankName?: string | null;
    accountName?: string | null;
    accountNumber?: string | null;
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class PaymentMethodEntity {
    constructor(private props: PaymentMethodProps) {
        this.props = props;
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get type() {
        return this.props.type;
    }

    get label() {
        return this.props.label;
    }

    get qrImageUrl() {
        return this.props.qrImageUrl;
    }

    get qrImagePath() {
        return this.props.qrImagePath;
    }

    get qrImageBucket() {
        return this.props.qrImageBucket;
    }

    get promptPayId() {
        return this.props.promptPayId;
    }

    get qrPayload() {
        return this.props.qrPayload;
    }

    get bankName() {
        return this.props.bankName;
    }

    get accountName() {
        return this.props.accountName;
    }

    get accountNumber() {
        return this.props.accountNumber;
    }

    get isActive() {
        return this.props.isActive;
    }

    get sortOrder() {
        return this.props.sortOrder;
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

    public static create(props: PaymentMethodProps): PaymentMethodEntity {
        if (props.type === 'BANK_TRANSFER' && (!props.bankName || !props.accountNumber)) {
            throw new Error('bankName and accountNumber are required when type is BANK_TRANSFER');
        }
        return new PaymentMethodEntity({...props});
    }

    public toJSON(): PaymentMethodProps {
        return {...this.props};
    }
}
