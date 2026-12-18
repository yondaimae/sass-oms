export type UtilitySettingType = 'ELECTRIC' | 'WATER';

export interface UtilitySettingProps {
    id?: string;
    workSpaceId?: string;
    type: UtilitySettingType;
    unitPrice: number;
    isActive: boolean;
    reason?: string;
    referenceId?: string | null;
    // เดือนที่เริ่มมีผล (ปี*100+เดือน) null = ใช้ได้ตั้งแต่ต้น ดู docs/fix/billing/rate-change-flow.md
    effectiveFromCycle?: number | null;
    actorId?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class UtilitySettingEntity {
    constructor(private props: UtilitySettingProps) {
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

    get unitPrice() {
        return this.props.unitPrice;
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

    get effectiveFromCycle() {
        return this.props.effectiveFromCycle;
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

    public static create(props: UtilitySettingProps): UtilitySettingEntity {
        return new UtilitySettingEntity({...props});
    }

    public toJSON(): UtilitySettingProps {
        return {...this.props};
    }
}
