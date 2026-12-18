import {roundMoney} from "@/server/share/libs/money";

export type MeterRecordUtilityType = 'ELECTRIC' | 'WATER';

export interface MeterRecordProps {
    id?: string;
    roomId: string;
    workSpaceId: string; // scope ของตัวเอง (phase 4) — ไม่ต้อง join rooms
    type: MeterRecordUtilityType;
    prevReading: number;
    currReading: number;
    unitPrice: number;
    totalAmount?: number;
    cycleMonth: number;
    cycleYear: number;
    isActive?: boolean;
    reason: string;
    referenceId: string | null;
    actorId: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class MeterRecordEntity {
    constructor(private props: MeterRecordProps) {
        this.validate();
        this.props = {
            ...props,
            totalAmount: props.totalAmount ?? this.calculateTotalAmount(),
        };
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

    get type() {
        return this.props.type;
    }

    get prevReading() {
        return this.props.prevReading;
    }

    get currReading() {
        return this.props.currReading;
    }

    get unitPrice() {
        return this.props.unitPrice;
    }

    get totalAmount() {
        return this.props.totalAmount;
    }

    get cycleMonth() {
        return this.props.cycleMonth;
    }

    get cycleYear() {
        return this.props.cycleYear;
    }

    get isActive() {
        return this.props.isActive ?? false;
    }

    get reason() {
        return this.props.reason;
    }

    get referenceId() {
        return this.props.referenceId;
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

    public static create(props: MeterRecordProps): MeterRecordEntity {
        return new MeterRecordEntity({...props});
    }

    public toJSON(): MeterRecordProps {
        return {...this.props};
    }

    private calculateTotalAmount(): number {
        return roundMoney((this.props.currReading - this.props.prevReading) * this.props.unitPrice, 2);
    }

    private validate() {
        if (this.props.currReading < this.props.prevReading) {
            throw new Error('Current reading must be greater than or equal to previous reading');
        }
        if (this.props.unitPrice < 0) {
            throw new Error('Unit price must be greater than or equal to zero');
        }
        if (this.props.cycleMonth < 1 || this.props.cycleMonth > 12) {
            throw new Error('Cycle month must be between 1 and 12');
        }
        if (!this.props.actorId) {
            throw new Error('actorId is required');
        }
    }
}
