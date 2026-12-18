import {SetupCompleteGuard} from "@/server/billing/applications/setup-complete-guard/setupCompleteGuard.service";

// BR-40 — meter ถามผ่าน BillingConfigPublicService ว่าหอตั้งค่าครั้งแรกครบหรือยัง (อ่านสด ไม่ผ่าน cache)
export class OnboardingSetupCompleteReadOrchestrator {
    constructor(private readonly guard: Pick<SetupCompleteGuard, 'isComplete'>) {
    }

    execute(workSpaceId: string): Promise<boolean> {
        return this.guard.isComplete(workSpaceId);
    }
}
