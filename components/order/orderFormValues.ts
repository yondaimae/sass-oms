// B4 — ค่าในฟอร์มกรอกออเดอร์ (ข้อความทั้งหมด — schema แปลงตอนส่ง) + ตัวช่วยเติมจากสูตร/รวมยอด — docs/feature/bakery/B4-order-entry.md
import {IResponseOrder, OrderFormInput} from "@/server/order/applications/dto/order.dto"
import {OrderCatalogOptions} from "@/server/order/domain/contracts/catalogOrderOptions.repository"
import {applyPresets, mergeOrderItems} from "@/server/order/domain/services/orderComposition.service"

export interface OrderFormItemValues {
    productId: string
    productAttributeId: string
    ballCount: string
    presetId: string
}

export interface OrderFormPackValues {
    packTypeId: string
    quantity: string
}

export interface OrderFormValues {
    customerName: string
    channel: string
    orderedOn: string
    dueOn: string
    items: OrderFormItemValues[]
    packs: OrderFormPackValues[]
    itemsAmount: string
    shippingAmount: string
    note: string
}

export const emptyItemRow: OrderFormItemValues = {productId: "", productAttributeId: "", ballCount: "", presetId: ""}

// แพ็กแสดงทุกชนิดที่เปิดอยู่ (ใส่จำนวน) + ชนิดที่อยู่ในออเดอร์เดิมแม้ถูกปิดแล้ว (กติกา 8)
export interface PackChoice {
    id: string
    name: string
    ballCount: number
    closed: boolean
}

export function packChoices(options: OrderCatalogOptions, order: IResponseOrder | null): PackChoice[] {
    const choices: PackChoice[] = options.packTypes.map((packType) => ({id: packType.id, name: packType.name, ballCount: packType.ballCount, closed: false}))
    for (const pack of order?.packs ?? []) {
        if (!choices.some((choice) => choice.id === pack.packTypeId)) {
            choices.push({id: pack.packTypeId, name: pack.packTypeName, ballCount: pack.packBallCount, closed: true})
        }
    }
    return choices
}

// แป้ง/ไส้ที่เลือกได้ = ที่เปิดอยู่ + ที่อยู่ในออเดอร์เดิม (แสดง "(ปิดแล้ว)")
export interface ProductChoice {
    id: string
    name: string
    closed: boolean
    attributes: { id: string; name: string; closed: boolean }[]
}

export function productChoices(options: OrderCatalogOptions, order: IResponseOrder | null): ProductChoice[] {
    const choices: ProductChoice[] = options.products.map((product) => ({
        id: product.id,
        name: product.name,
        closed: false,
        attributes: product.attributes.map((attribute) => ({id: attribute.id, name: attribute.name, closed: false})),
    }))
    for (const item of order?.items ?? []) {
        let product = choices.find((choice) => choice.id === item.productId)
        if (!product) {
            product = {id: item.productId, name: item.productName, closed: true, attributes: []}
            choices.push(product)
        }
        if (item.productAttributeId && !product.attributes.some((attribute) => attribute.id === item.productAttributeId)) {
            product.attributes.push({id: item.productAttributeId, name: item.attributeName ?? "", closed: true})
        }
    }
    return choices
}

export function initialFormValues(today: string, packs: PackChoice[], order: IResponseOrder | null): OrderFormValues {
    const quantityOf = (packTypeId: string) => order?.packs.find((pack) => pack.packTypeId === packTypeId)?.quantity
    return {
        customerName: order?.customerName ?? "",
        channel: order?.channel ?? "LINE",
        orderedOn: order?.orderedOn ?? today,
        dueOn: order?.dueOn ?? "",
        items: order && order.items.length > 0
            ? order.items.map((item) => ({
                productId: item.productId,
                productAttributeId: item.productAttributeId ?? "",
                ballCount: String(item.ballCount),
                presetId: item.presetId ?? "",
            }))
            : [emptyItemRow],
        packs: packs.map((pack) => ({packTypeId: pack.id, quantity: quantityOf(pack.id) ? String(quantityOf(pack.id)) : ""})),
        itemsAmount: order ? String(order.itemsAmount) : "",
        shippingAmount: order ? String(order.shippingAmount) : "",
        note: order?.note ?? "",
    }
}

// review M2 — แพ็กในฟอร์มอ้างด้วย packTypeId (ไม่ใช่ลำดับ) · ชนิดที่เพิ่งเปิดหลัง router.refresh() ต่อท้ายให้ ไม่ทับค่าที่กรอก
export function syncPackValues(current: OrderFormPackValues[], packs: PackChoice[]): OrderFormPackValues[] | null {
    const missing = packs.filter((pack) => !current.some((row) => row.packTypeId === pack.id))
    return missing.length === 0 ? null : [...current, ...missing.map((pack) => ({packTypeId: pack.id, quantity: ""}))]
}

// error ที่ฟอร์มแสดงใต้ช่อง — path อื่นขึ้นเป็น toast (review M3: ไม่ให้กดบันทึกแล้วเงียบ)
export const isShownErrorPath = (path: string) =>
    /^(customerName|channel|orderedOn|dueOn|items|packs|itemsAmount|shippingAmount|note)$|^items\.\d+\.(productId|ballCount)$|^packs\.\d+\.quantity$/.test(path)

// กติกา 4 — เติมจากสูตร × จำนวน: เพิ่มแถวขนม (รวมคู่ซ้ำกับแถวที่มีอยู่) + บวกจำนวนแพ็กของสูตร · แก้ทีละแถวต่อได้
export function addPresetToForm(values: OrderFormValues, preset: OrderCatalogOptions["presets"][number], quantity: number): Pick<OrderFormValues, "items" | "packs"> {
    const added = applyPresets([{preset, quantity}])
    const existing = values.items
        .filter((item) => item.productId)
        .map((item) => ({
            productId: item.productId,
            productAttributeId: item.productAttributeId || null,
            ballCount: Number(item.ballCount) || 0,
            presetId: item.presetId || null,
        }))
    const merged = mergeOrderItems([...existing, ...added.items])
    const packs = values.packs.map((pack) => {
        const extra = added.packs.filter((row) => row.packTypeId === pack.packTypeId).reduce((sum, row) => sum + row.quantity, 0)
        return extra > 0 ? {...pack, quantity: String((Number(pack.quantity) || 0) + extra)} : pack
    })
    return {
        items: merged.map((item) => ({
            productId: item.productId,
            productAttributeId: item.productAttributeId ?? "",
            ballCount: String(item.ballCount),
            presetId: item.presetId ?? "",
        })),
        packs,
    }
}

// ค่าที่ส่งเข้า action (ตัดแถวว่างที่ยังไม่เลือกแป้งและไม่ใส่จำนวน)
// itemRows[i] = index ของแถวในฟอร์มของ items[i] — ใช้ย้าย error ของ schema กลับไปแถวที่ถูก (review M4)
export function toOrderInput(values: OrderFormValues): OrderFormInput & { itemRows: number[] } {
    const itemRows = values.items.map((item, index) => (item.productId || item.ballCount ? index : -1)).filter((index) => index >= 0)
    return {
        itemRows,
        customerName: values.customerName,
        channel: values.channel as OrderFormInput["channel"],
        orderedOn: values.orderedOn,
        dueOn: values.dueOn,
        items: itemRows.map((index) => values.items[index]).map((item) => ({
                productId: item.productId,
                productAttributeId: item.productAttributeId || null,
                ballCount: item.ballCount,
                presetId: item.presetId || null,
            })),
        packs: values.packs.map((pack) => ({packTypeId: pack.packTypeId, quantity: pack.quantity || 0})),
        itemsAmount: values.itemsAmount,
        shippingAmount: values.shippingAmount,
        note: values.note,
    }
}

export const formatBaht = (amount: number) =>
    amount.toLocaleString("th-TH", {minimumFractionDigits: 0, maximumFractionDigits: 2})

// "2026-12-24" → "24 ธ.ค. 69" (วันตามปฏิทิน ไม่แปลงเขตเวลา)
export const formatShopDate = (iso: string) =>
    new Date(`${iso}T00:00:00.000Z`).toLocaleDateString("th-TH", {day: "numeric", month: "short", year: "2-digit", timeZone: "UTC"})
