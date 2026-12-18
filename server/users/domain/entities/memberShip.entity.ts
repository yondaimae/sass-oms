export interface MembershipProps {
    id?: string;
    profileId: string;
    workspaceId: string;
    roleId: string;
    createdAt?: Date;
}

export class MembershipEntity {
    private props: MembershipProps;

    constructor(props: MembershipProps) {
        this.props = props;
    }

    // Getters
    get id(): string | undefined {
        return this.props.id;
    }

    get profileId(): string {
        return this.props.profileId;
    }

    get workspaceId(): string {
        return this.props.workspaceId;
    }

    get roleId(): string {
        return this.props.roleId;
    }

    // Factory Method (ใช้สร้าง Object ใหม่)
    public static create(props: Omit<MembershipProps, 'id' | 'createdAt'>): MembershipEntity {
        // Business Rule: ตรวจสอบข้อมูลบังคับ
        if (!props.profileId || !props.workspaceId || !props.roleId) {
            throw new Error("Missing required fields for Membership");
        }

        return new MembershipEntity({
            ...props,
            createdAt: new Date()
        });
    }

    // Business Logic Methods
    // เช่น การเปลี่ยน Role ของสมาชิก
    public changeRole(newRoleId: string): void {
        if (this.props.roleId === newRoleId) {
            throw new Error("Member already has this role");
        }
        this.props.roleId = newRoleId;
    }

    // แปลงข้อมูลส่งออกไปให้ Prisma หรือ Service
    public toJSON(): MembershipProps {
        return {...this.props};
    }
}
