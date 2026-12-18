import {ITransactionClient, Prisma, PrismaClient, Profile} from "@/server/share/libs/prisma";
import {ProfileEntity} from "@/server/users/domain/entities/profile.entity";
import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";
import {decryptPII, encryptPII} from "@/server/share/libs/crypto/piiCipher";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class ProfilePrismaRepository implements IProfileRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    /**
     * บันทึกข้อมูล Profile ใหม่ — สร้าง Entity ภายในเพื่อรัน business validation ก่อนบันทึก
     * แล้วคืนเฉพาะ shape ที่ผู้เรียกใช้ (ไม่คืน Entity ออกไปข้ามขอบเขต domain)
     */
    public async create(props: { id: string; email: string; firstName: string; lastName: string }): Promise<{ id: string; fullName: string } | null> {
        const profile = ProfileEntity.create(props);
        const dataToSave = this.toPersistence(profile);
        const createProfile = await this.client.profile.create({
            data: dataToSave,
        });
        if (!createProfile) return null;
        const entity = this.toDomain(createProfile);
        return {id: entity.id as string, fullName: entity.fullName};
    }

    public async findByEmail(email: string): Promise<{ id: string } | null> {
        const profile = await this.client.profile.findUnique({
            where: {email},
        });
        return profile ? {id: profile.id} : null;
    }

    public async assignToMemberShip(profileId: string, workspaceId: string, roleId: string, tenantId: string): Promise<void> {
        await this.client.membership.create({
            data: {
                profileId,
                workspaceId,
                roleId,
                tenantId,
            },
        });
    }

    public async findById(id: string): Promise<{ id: string } | null> {
        const profile = await this.client.profile.findUnique({
            where: {id: id},
        });
        return profile ? {id: profile.id} : null;
    }

    public async findProfileById(id: string): Promise<ProfileEntity | null> {
        const profile = await this.client.profile.findUnique({
            where: {id},
        });
        return profile ? this.toDomain(profile) : null;
    }

    public async update(profile: ProfileEntity): Promise<ProfileEntity | null> {
        const dataToSave = this.toPersistence(profile);
        const updated = await this.client.profile.update({
            where: {id: profile.id},
            data: dataToSave,
        });
        return updated ? this.toDomain(updated) : null;
    }

    public async findManyByIds(ids: string[]): Promise<ProfileEntity[]> {
        if (!ids.length) return [];
        const profiles = await this.client.profile.findMany({where: {id: {in: ids}}});
        return profiles.map((profile) => this.toDomain(profile));
    }

    /**
     * แปลงข้อมูลจาก Prisma Model (Persistence Layer) เป็น Profile Entity (Domain Layer)
     * ถอดรหัส firstName/lastName/phone กลับเป็น plaintext ที่นี่ — เหนือ repository ขึ้นไปเห็นแต่ plaintext
     */
    private toDomain(prismaProfile: Profile): ProfileEntity {
        return ProfileEntity.create({
            ...prismaProfile,
            firstName: decryptPII(prismaProfile.firstName),
            lastName: decryptPII(prismaProfile.lastName),
            phone: prismaProfile.phone ? decryptPII(prismaProfile.phone) : null,
        });
    }

    /**
     * แปลงข้อมูลจาก Profile Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     * เข้ารหัส firstName/lastName/phone ที่นี่ — จุดเดียวที่ plaintext ถูกแปลงเป็น ciphertext ก่อนลง DB
     */
    private toPersistence(profileEntity: ProfileEntity): Prisma.ProfileCreateInput {
        const profile = profileEntity.toJSON()
        return {
            id: profile.id as string,
            ...profile,
            firstName: encryptPII(profile.firstName),
            lastName: encryptPII(profile.lastName),
            phone: profile.phone ? encryptPII(profile.phone) : null,
        };
    }
}
