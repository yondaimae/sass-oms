import {IProductRepository as IBillingProductContract} from "@/server/billing/domain/contracts/product.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    ProductHasActiveCheckUseCase
} from "@/server/catalog/applications/product-has-active-check/productHasActiveCheck.usecase";

// B2 — public surface ของ catalog ให้ domain อื่น (ตอนนี้: checklist ตั้งค่าครั้งแรกของ billing — hasProduct)
// ทุก method ผ่าน UseCase · อ่านสดเสมอ ห้ามห่อ cache (architecture/publicServiceCache.spec.ts)
export class ProductPublicService implements IBillingProductContract {
    constructor(private readonly hasActiveCheckUseCase: ProductHasActiveCheckUseCase) {
    }

    hasActiveProduct(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.hasActiveCheckUseCase.handle(workSpaceId, traceId, audit);
    }
}
