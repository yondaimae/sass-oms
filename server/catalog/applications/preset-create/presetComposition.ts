import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";
import {IProductRepository} from "@/server/catalog/domain/repositories/product.repository";
import {PresetItemInput} from "@/server/catalog/domain/repositories/preset.repository";
import {PresetItemDraft, presetProblemError, presetProblems} from "@/server/catalog/domain/services/presetValidity.service";

// B3 — ตรวจเนื้อสูตรก่อนบันทึก (ใช้ร่วม create/update) — อ่านแพ็ก + แป้ง/ไส้ของร้านนี้สดจากฐาน แล้วโยนปัญหาข้อแรก
// แป้งของร้านอื่นไม่อยู่ใน list(workSpaceId) · แพ็กของร้านอื่น findById คืน null → ใช้ไม่ได้ (กติกา 8)
// list() = แป้งที่ไม่ถูกลบพร้อมไส้ที่ไม่ถูกลบ (ไส้ค้างใต้แป้งที่ถูกลบไม่มีในนี้ — L1) · จำนวนแป้งของร้านน้อย อ่านทั้งร้านครั้งเดียว
export async function assertPresetComposable(
    packTypeRepository: IPackTypeRepository,
    productRepository: IProductRepository,
    workSpaceId: string,
    packTypeId: string,
    items: PresetItemDraft[],
): Promise<void> {
    const [packType, products] = await Promise.all([
        packTypeRepository.findById(packTypeId, workSpaceId),
        productRepository.list(workSpaceId),
    ]);
    const problems = presetProblems(
        items,
        packType ? {ballCount: packType.ballCount, isActive: packType.isActive} : null,
        products.map((product) => ({
            id: product.id as string,
            isActive: product.isActive,
            attributes: product.attributes.map((attribute) => ({id: attribute.id as string, isActive: attribute.isActive})),
        })),
    );
    if (problems.length > 0) throw presetProblemError(problems[0]);
}

// ลำดับแถว = ลำดับที่กรอก
export const toPresetItemInputs = (items: PresetItemDraft[]): PresetItemInput[] =>
    items.map(({productId, productAttributeId, ballCount}, sortOrder) => ({productId, productAttributeId, ballCount, sortOrder}));
