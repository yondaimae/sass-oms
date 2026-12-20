// B3 — สูตร = แพ็กหนึ่งใบใส่แป้ง/ไส้อะไรกี่ลูก — docs/feature/bakery/B3-pack-types-presets.md
// รายการ (items) ไม่มี soft delete: แก้สูตร = แทนรายการทั้งชุดในธุรกรรมเดียว
// "ใช้ได้หรือไม่" ไม่เก็บในฐาน — คำนวณตอนอ่านด้วย presetProblems() (domain/services/presetValidity.service.ts)
export interface PresetItemProps {
    id?: string;
    productId: string;
    productAttributeId: string | null; // null = แป้งที่ไม่มีไส้
    ballCount: number; // ≥ 1
    sortOrder: number;
    // ชื่อตอนอ่าน (มาจาก relation แม้แป้ง/ไส้ถูกลบแล้ว — ใช้แสดงเหตุผล "ต้องแก้") · ไม่ใช้ตอนเขียน
    productName?: string;
    attributeName?: string | null;
}

export interface PresetProps {
    id?: string;
    workSpaceId: string;
    name: string;
    packTypeId: string;
    packTypeName?: string; // ชื่อตอนอ่าน (มาจาก relation แม้แพ็กถูกลบแล้ว) · ไม่ใช้ตอนเขียน
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
    items: PresetItemProps[];
}

export class PresetEntity {
    private constructor(private props: PresetProps) {
    }

    get id() {
        return this.props.id;
    }

    get workSpaceId() {
        return this.props.workSpaceId;
    }

    get name() {
        return this.props.name;
    }

    get packTypeId() {
        return this.props.packTypeId;
    }

    get packTypeName() {
        return this.props.packTypeName;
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

    get deletedAt() {
        return this.props.deletedAt;
    }

    get items(): PresetItemProps[] {
        return this.props.items.map((item) => ({...item}));
    }

    public static create(props: PresetProps): PresetEntity {
        return new PresetEntity({...props, items: props.items.map((item) => ({...item}))});
    }

    public toJSON(): PresetProps {
        return {...this.props, items: this.items};
    }
}
