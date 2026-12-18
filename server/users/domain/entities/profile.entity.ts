// src/domain/entities/Profile.ts

export interface ProfileProps {
    id?: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    avatarUrl?: string | null;
    avatarPath?: string | null;
    avatarBucket?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export class ProfileEntity {
    private readonly props: ProfileProps;

    private constructor(props: ProfileProps) {
        this.props = {
            ...props,
            phone: props.phone || null,
            avatarUrl: props.avatarUrl || null,
            avatarPath: props.avatarPath || null,
            avatarBucket: props.avatarBucket || null,
            createdAt: props.createdAt || new Date(),
            updatedAt: props.updatedAt || new Date(),
            deletedAt: props.deletedAt || null,
        };
    }

    // Getters
    get id(): string | undefined {
        return this.props.id;
    }

    get email(): string {
        return this.props.email;
    }

    get firstName(): string {
        return this.props.firstName;
    }

    get lastName(): string {
        return this.props.lastName;
    }

    get fullName(): string {
        return `${this.props.firstName} ${this.props.lastName}`;
    }

    get phone(): string | null | undefined {
        return this.props.phone;
    }

    get avatarUrl(): string | null | undefined {
        return this.props.avatarUrl;
    }

    get avatarPath(): string | null | undefined {
        return this.props.avatarPath;
    }

    get avatarBucket(): string | null | undefined {
        return this.props.avatarBucket;
    }

    get createdAt(): Date {
        return this.props.createdAt || new Date();
    }

    get updatedAt(): Date | undefined {
        return this.props.updatedAt;
    }

    get deletedAt(): Date | null | undefined {
        return this.props.deletedAt;
    }

    public static create(props: Omit<ProfileProps, 'createdAt' | 'updatedAt'>): ProfileEntity {
        // ใส่ Logic การ Validate ตรงนี้ได้เลย เช่น ตรวจสอบ email format
        if (!props.email.includes('@')) {
            throw new Error("Invalid email format");
        }

        return new ProfileEntity({...props});
    }

    // Business Logic Methods
    public updateName(firstName: string, lastName: string): void {
        this.props.firstName = firstName;
        this.props.lastName = lastName;
        this.props.updatedAt = new Date();
    }

    /**
     * Domain Behavior: Update Profile (firstName, lastName, phone, avatar)
     */
    public updateProfile(props: {
        firstName: string;
        lastName: string;
        phone?: string | null;
        avatarPath?: string | null;
        avatarBucket?: string | null;
    }): void {
        this.props.firstName = props.firstName;
        this.props.lastName = props.lastName;
        this.props.phone = props.phone ?? null;
        // avatarUrl ไม่รับจากภายนอก — URL ที่ใช้แสดงสร้างจาก avatarPath ตอนอ่าน (docs/fix/storage/client-supplied-logo-avatar-url.md)
        this.props.avatarPath = props.avatarPath ?? null;
        this.props.avatarBucket = props.avatarBucket ?? null;
        this.props.updatedAt = new Date();
    }

    // แปลงกลับเป็น Object สำหรับใช้งาน
    public toJSON(): ProfileProps {
        return {...this.props};
    }
}
