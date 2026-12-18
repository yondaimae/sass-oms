export type TenantStatusValue = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELED';

interface TenantProps {
    id?: string;
    name: string;
    planId: string;
    status?: TenantStatusValue;
    trialEndsAt?: Date | null;
    currentPeriodEnd?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class TenantEntity {
    private readonly props: TenantProps;

    // ใช้ private constructor เพื่อบังคับให้ Entity ถูกสร้างขึ้นผ่าน Factory Method เท่านั้น
    private constructor(props: TenantProps) {
        this.props = {
            ...props,
            status: props.status || 'TRIALING',
            trialEndsAt: props.trialEndsAt || null,
            currentPeriodEnd: props.currentPeriodEnd || null,
            createdAt: props.createdAt || new Date(),
            updatedAt: props.updatedAt || new Date(),
            deletedAt: props.deletedAt || null,
        };
    }

    /**
     * Factory Method สำหรับการสร้าง Tenant ใหม่
     * ใช้สำหรับสร้าง Tenant โดยกำหนดค่าที่จำเป็น
     */
    public static create(props: TenantProps): TenantEntity {
        if (!props.name || props.name.trim().length === 0) {
            throw new Error("Tenant name is required.");
        }

        if (!props.planId) {
            throw new Error("Plan ID is required.");
        }

        return new TenantEntity(props);
    }

    // Getter สำหรับเข้าถึงข้อมูลแบบ Read-only
    public get id(): string | undefined {
        return this.props.id;
    }

    public get name(): string {
        return this.props.name;
    }

    public get planId(): string {
        return this.props.planId;
    }

    public get status(): TenantStatusValue {
        return this.props.status!;
    }

    public get trialEndsAt(): Date | null {
        return this.props.trialEndsAt ?? null;
    }

    public get currentPeriodEnd(): Date | null {
        return this.props.currentPeriodEnd ?? null;
    }

    public get createdAt(): Date {
        return this.props.createdAt!;
    }

    public get updatedAt(): Date {
        return this.props.updatedAt!;
    }

    public get deletedAt(): Date | null | undefined {
        return this.props.deletedAt;
    }

    /**
     * Domain Behavior: Update Name
     * ใช้สำหรับการเปลี่ยนชื่อ Tenant
     */
    public updateName(newName: string): void {
        if (!newName || newName.trim().length === 0) {
            throw new Error("New name must not be empty");
        }
        this.props.name = newName;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Mark as Deleted
     * เปลี่ยนสถานะ `deletedAt` ของ Tenant
     */
    public markAsDeleted(): void {
        if (this.props.deletedAt) {
            throw new Error("Tenant is already deleted.");
        }
        this.props.deletedAt = new Date();
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Update Plan
     * ใช้สำหรับเปลี่ยนแผน (PlanID)
     */
    public updatePlan(planId: string): void {
        if (!planId) {
            throw new Error("Plan ID is required.");
        }
        this.props.planId = planId;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Activate — ใช้ตอน admin mark ว่า tenant จ่ายเงินแล้ว/สลับแผนแบบ manual
     * ตั้ง status เป็น ACTIVE และต่ออายุ currentPeriodEnd เสมอ (ไม่ใช่แค่เปลี่ยน planId เฉยๆ)
     */
    public activate(planId: string, currentPeriodEnd: Date): void {
        if (!planId) {
            throw new Error("Plan ID is required.");
        }
        this.props.planId = planId;
        this.props.status = 'ACTIVE';
        this.props.currentPeriodEnd = currentPeriodEnd;
        this.props.updatedAt = new Date();
    }
}
