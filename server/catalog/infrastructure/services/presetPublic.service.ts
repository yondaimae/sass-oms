import {ICatalogOrderOptionsRepository as IOrderCatalogContract} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    CatalogOrderOptionsReadUseCase
} from "@/server/catalog/applications/catalog-order-options-read/catalogOrderOptionsRead.usecase";

// B4 — public surface ของสูตร/ตัวเลือก catalog ให้ domain อื่น (ตอนนี้: หน้ากรอกออเดอร์ของ order — ส่งต่อ B4 ใน docs/crumb/B3-RESULT.md)
// ทุก method ผ่าน UseCase · อ่านสดเสมอ ห้ามห่อ cache (architecture/publicServiceCache.spec.ts)
export class PresetPublicService implements IOrderCatalogContract {
    constructor(private readonly orderOptionsReadUseCase: CatalogOrderOptionsReadUseCase) {
    }

    listOrderOptions(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.orderOptionsReadUseCase.handle({workSpaceId}, traceId, audit);
    }
}
