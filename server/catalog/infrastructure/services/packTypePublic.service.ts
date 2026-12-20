import {IPackTypeRepository as IBillingPackTypeContract} from "@/server/billing/domain/contracts/packType.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    PackTypeHasActiveCheckUseCase
} from "@/server/catalog/applications/pack-type-has-active-check/packTypeHasActiveCheck.usecase";

// B3 — public surface ของแพ็กให้ domain อื่น (ตอนนี้: checklist ตั้งค่าครั้งแรกของ billing — hasPackType)
// ทุก method ผ่าน UseCase · อ่านสดเสมอ ห้ามห่อ cache (architecture/publicServiceCache.spec.ts)
export class PackTypePublicService implements IBillingPackTypeContract {
    constructor(private readonly hasActiveCheckUseCase: PackTypeHasActiveCheckUseCase) {
    }

    hasActivePackType(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.hasActiveCheckUseCase.handle(workSpaceId, traceId, audit);
    }
}
