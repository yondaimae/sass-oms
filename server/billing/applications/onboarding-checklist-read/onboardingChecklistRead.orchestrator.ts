import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {IWorkSpaceRepository} from "@/server/billing/domain/contracts/workSpace.repository";
import {IProductRepository} from "@/server/billing/domain/contracts/product.repository";
import {IPackTypeRepository} from "@/server/billing/domain/contracts/packType.repository";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";

// อ่านสดเสมอ ไม่มี cache — ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
// S2a — ตัดขั้นของหอ (ค่าส่วนกลาง/ค่าน้ำไฟ/รอบบิล/ห้อง) ออก (docs/feature/bakery/S2a-remove-dorm-business-code.md)
export class OnboardingChecklistReadOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly workSpaceRepository: IWorkSpaceRepository,
        // B2 — ProductPublicService ของ catalog (docs/feature/bakery/B2-products-attributes.md)
        private readonly productRepository: IProductRepository,
        // B3 — PackTypePublicService ของ catalog (docs/feature/bakery/B3-pack-types-presets.md)
        private readonly packTypeRepository: IPackTypeRepository,
    ) {
    }

    async execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus> {
        const [everPaymentMethodCount, activePaymentMethodCount, hasWorkSpaceProfile, hasProduct, hasPackType] = await Promise.all([
            this.paymentMethodRepository.countEverByWorkSpaceId(workSpaceId),
            this.paymentMethodRepository.countActiveByWorkSpaceId(workSpaceId),
            this.workSpaceRepository.hasCompletedProfile(workSpaceId),
            this.productRepository.hasActiveProduct(workSpaceId),
            this.packTypeRepository.hasActivePackType(workSpaceId),
        ]);

        return {
            hasWorkSpaceProfile,
            hasProduct,
            hasPackType,
            // เคยใส่ช่องทาง (ลบทีหลังไม่ล็อกกลับ) — ข้อมูลประกอบ ไม่บังคับ
            hasPaymentMethod: everPaymentMethodCount > 0,
            hasActivePaymentMethod: activePaymentMethodCount > 0,
        };
    }
}
