export interface WorkSpaceProps {
    id?: string;
    name: string;
    description?: string | null;
    logoUrl?: string | null;
    logoPath?: string | null;
    logoBucket?: string | null;
    address?: string | null;
    mobile?: string | null;
    phone?: string | null;
    tenantId: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
    setupCompletedAt?: Date | null;
    tourCompletedAt?: Date | null;
}

export class WorkSpaceEntity {
    private readonly props: WorkSpaceProps;

    private constructor(props: WorkSpaceProps) {
        this.props = {
            ...props,
            description: props.description || null,
            logoUrl: props.logoUrl || null,
            logoPath: props.logoPath || null,
            logoBucket: props.logoBucket || null,
            address: props.address || null,
            mobile: props.mobile || null,
            phone: props.phone || null,
            createdAt: props.createdAt || new Date(),
            updatedAt: props.updatedAt || new Date(),
            deletedAt: props.deletedAt || null,
            setupCompletedAt: props.setupCompletedAt || null,
            tourCompletedAt: props.tourCompletedAt || null,
        };
    }

    // Getters
    public get id(): string | undefined {
        return this.props.id;
    }

    public get name(): string {
        return this.props.name;
    }

    public get description(): string | null | undefined {
        return this.props.description;
    }

    public get logoUrl(): string | null | undefined {
        return this.props.logoUrl;
    }

    public get logoPath(): string | null | undefined {
        return this.props.logoPath;
    }

    public get logoBucket(): string | null | undefined {
        return this.props.logoBucket;
    }

    public get address(): string | null | undefined {
        return this.props.address;
    }

    public get mobile(): string | null | undefined {
        return this.props.mobile;
    }

    public get phone(): string | null | undefined {
        return this.props.phone;
    }

    public get tenantId(): string {
        return this.props.tenantId;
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

    public get setupCompletedAt(): Date | null | undefined {
        return this.props.setupCompletedAt;
    }

    public get tourCompletedAt(): Date | null | undefined {
        return this.props.tourCompletedAt;
    }

    /**
     * Factory Method สำหรับการสร้าง WorkSpace ใหม่
     */
    public static create(props: WorkSpaceProps): WorkSpaceEntity {
        if (!props.name || props.name.trim().length < 3) {
            throw new Error("WorkSpace name must be at least 3 characters long.");
        }

        if (!props.tenantId) {
            throw new Error("Tenant ID is required to create a workspace.");
        }

        return new WorkSpaceEntity(props);
    }

    /**
     * Domain Behavior: Update Name
     */
    public updateName(newName: string): void {
        if (!newName || newName.trim().length < 3) {
            throw new Error("New name must be at least 3 characters long.");
        }
        this.props.name = newName;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Update Description
     */
    public updateDescription(newDescription: string | null): void {
        this.props.description = newDescription;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Update Profile (name, logo, address, mobile, phone)
     */
    public updateProfile(props: {
        name: string;
        description?: string | null;
        logoPath?: string | null;
        logoBucket?: string | null;
        address?: string | null;
        mobile?: string | null;
        phone?: string | null;
    }): void {
        if (!props.name || props.name.trim().length < 3) {
            throw new Error("New name must be at least 3 characters long.");
        }
        this.props.name = props.name;
        this.props.description = props.description ?? null;
        // logoUrl ไม่รับจากภายนอก — URL ที่ใช้แสดงสร้างจาก logoPath ตอนอ่าน (docs/fix/storage/client-supplied-logo-avatar-url.md)
        this.props.logoPath = props.logoPath ?? null;
        this.props.logoBucket = props.logoBucket ?? null;
        this.props.address = props.address ?? null;
        this.props.mobile = props.mobile ?? null;
        this.props.phone = props.phone ?? null;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Complete First-Time Setup (wizard finished or skipped)
     */
    public completeSetup(): void {
        this.props.setupCompletedAt = new Date();
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Complete Product Tour (finished all steps or skipped)
     */
    public completeTour(): void {
        this.props.tourCompletedAt = new Date();
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Mark as Deleted
     */
    public markAsDeleted(): void {
        if (this.props.deletedAt) {
            throw new Error("WorkSpace is already deleted.");
        }
        this.props.deletedAt = new Date();
        this.props.updatedAt = new Date();
    }

    public toJSON(): WorkSpaceProps {
        return {...this.props};
    }
}
