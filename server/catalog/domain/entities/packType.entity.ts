// B3 — แพ็กของร้าน (ถุง 10 ลูก · กล่อง 20 ลูก) — docs/feature/bakery/B3-pack-types-presets.md
// ลบ = soft delete · ปิด = ยังอยู่แต่เลือกตอนตั้งสูตร/กรอกออเดอร์ใหม่ไม่ได้ · ปิด/ลบ/เปลี่ยนขนาดได้เสมอ แม้สูตรใช้อยู่ (สูตรขึ้น "ต้องแก้")
export interface PackTypeProps {
    id?: string;
    workSpaceId: string;
    name: string;
    ballCount: number; // กี่ลูกต่อแพ็ก ≥ 1
    price: number | null; // ยังไม่ใช้ (ยังไม่มี UI)
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class PackTypeEntity {
    private constructor(private props: PackTypeProps) {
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

    get ballCount() {
        return this.props.ballCount;
    }

    get price() {
        return this.props.price;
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

    public static create(props: PackTypeProps): PackTypeEntity {
        return new PackTypeEntity({...props});
    }

    public toJSON(): PackTypeProps {
        return {...this.props};
    }
}
