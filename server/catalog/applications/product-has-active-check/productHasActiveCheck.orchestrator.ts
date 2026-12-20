import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";

// B2 — onboarding (hasProduct): มีแป้งที่เปิดอยู่และไม่ถูกลบอย่างน้อย 1 อย่าง — อ่านสด ไม่ cache
export type ProductHasActiveCheckCommand = string; // workSpaceId

export class ProductHasActiveCheckOrchestrator {
    constructor(private readonly repository: IProductRepository) {
    }

    async execute(workSpaceId: ProductHasActiveCheckCommand): Promise<boolean> {
        return (await this.repository.countActive(workSpaceId)) > 0;
    }
}
