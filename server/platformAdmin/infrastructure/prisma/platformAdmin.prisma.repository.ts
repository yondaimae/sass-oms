import {IPlatformAdminRepository} from "@/server/platformAdmin/domain/repositories/platformAdmin.repository";
import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class PlatformAdminPrismaRepository implements IPlatformAdminRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async isPlatformAdmin(profileId: string): Promise<boolean> {
        const count = await this.client.platformAdmin.count({where: {profileId, deletedAt: null}});
        return count > 0;
    }

    public async listActiveProfileIds(): Promise<string[]> {
        const admins = await this.client.platformAdmin.findMany({
            where: {deletedAt: null},
            select: {profileId: true},
        });
        return admins.map((admin) => admin.profileId);
    }
}
