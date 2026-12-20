import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {IResponsePreset} from "@/server/catalog/applications/dto/preset.dto"
import {PresetProblem} from "@/server/catalog/domain/services/presetValidity.service"

const text = MessageKeyMap.content

// B3 — เหตุผลของป้าย "ต้องแก้" เป็นคำของร้าน — ชื่อแป้ง/ไส้มาจากรายการในสูตร (อ่านได้แม้ถูกลบแล้ว)
export function presetProblemText(problem: PresetProblem, preset: IResponsePreset): string {
    const productName = (productId: string) => preset.items.find((item) => item.productId === productId)?.productName ?? ""
    switch (problem.code) {
        case 'PACK_TYPE_UNAVAILABLE':
            return t(text.presetPageProblemPackType)
        case 'PRODUCT_UNAVAILABLE':
            return t(text.presetPageProblemProduct, {name: productName(problem.productId)})
        case 'ATTRIBUTE_UNAVAILABLE':
            return t(text.presetPageProblemAttribute, {
                name: preset.items.find((item) => item.productAttributeId === problem.productAttributeId)?.attributeName ?? "",
            })
        case 'ATTRIBUTE_REQUIRED':
            return t(text.presetPageProblemAttributeRequired, {name: productName(problem.productId)})
        case 'DUPLICATE_ITEM':
            return t(text.presetPageProblemDuplicate)
        case 'BALL_COUNT_MISMATCH':
            return t(text.presetPageProblemBallCount, {total: problem.total, packSize: problem.packSize})
        case 'NO_ITEMS':
            return t(text.presetPageProblemNoItems)
    }
}
