import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {ITenantTrialRepository} from "@/server/tenant/domain/repositories/tenantTrial.repository";

// C2 — WorkSpaces/Tenant อยู่ใน tenant domain เดียวกัน ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TenantTrialPrismaRepository implements ITenantTrialRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async endTrialByWorkSpaceId(workSpaceId: string, now: Date): Promise<boolean> {
        const workspace = await this.client.workSpaces.findFirst({where: {id: workSpaceId, deletedAt: null}, select: {tenantId: true}});
        if (!workspace) return false;
        const {count} = await this.client.tenant.updateMany({
            where: {id: workspace.tenantId, status: 'TRIALING', deletedAt: null},
            data: {status: 'EXPIRED', trialEndsAt: now},
        });
        return count === 1;
    }
}
