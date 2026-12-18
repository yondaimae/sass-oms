import {
    IResponseOnboardingChecklistStatus,
    isOnboardingComplete,
} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {BillingSetupIncompleteError} from "@/server/billing/domain/errors/billing.error";

// BR-40 — กติกาเดียวกับ redirect ของ app/(dashboard)/(protected)/layout.tsx แต่บังคับที่ server (เรียก action ตรงก็ผ่านไม่ได้)
// reader ต้องเป็น OnboardingChecklistReadOrchestrator ตัวไม่ห่อ cache — guard ห้ามอ่าน cache (docs/fix/cache/a2-uncache-guard-reads.md)
// ดู docs/fix/business-rules/phase1-br-fixes.md
export class SetupCompleteGuard {
    constructor(private readonly checklistReader: { execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus> }) {
    }

    async isComplete(workSpaceId: string): Promise<boolean> {
        return isOnboardingComplete(await this.checklistReader.execute(workSpaceId));
    }

    async assertComplete(workSpaceId: string): Promise<void> {
        if (!await this.isComplete(workSpaceId)) {
            throw new BillingSetupIncompleteError();
        }
    }
}
