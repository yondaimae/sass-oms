import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {ITrialClaimRepository} from "@/server/auth/domain/repositories/trialClaim.repository";

// C2 — ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TrialClaimPrismaRepository implements ITrialClaimRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async exists(keyHash: string): Promise<boolean> {
        return (await this.client.trialClaim.count({where: {keyHash}})) > 0;
    }

    // ON CONFLICT DO NOTHING (skipDuplicates) — ชน unique ไม่ throw และไม่ทำให้ transaction ของผู้เรียก abort แบบ create ที่โยน P2002
    async claim(keyHash: string): Promise<boolean> {
        const {count} = await this.client.trialClaim.createMany({data: [{keyHash}], skipDuplicates: true});
        return count === 1;
    }
}
