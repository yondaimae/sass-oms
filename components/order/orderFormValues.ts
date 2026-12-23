// B4 — ค่าในฟอร์มกรอกออเดอร์ (ข้อความทั้งหมด — schema แปลงตอนส่ง) + ตัวช่วยเติมจากสูตร/รวมยอด — docs/feature/bakery/B4-order-entry.md
import {IResponseOrder, OrderFormInput} from "@/server/order/applications/dto/order.dto"
import {OrderCatalogOptions} from "@/server/order/domain/contracts/catalogOrderOptions.repository"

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

// B4b — สูตรที่เติมในออเดอร์ (1 สูตร/ออเดอร์) — แถวขนมที่ presetId ตรงกัน = "สั่งตามสูตร" · presetId ว่าง = "สั่งแยกเดี่ยว"
export interface OrderFormPresetValues {
    presetId: string
    quantity: string
}

export interface OrderFormValues {
    customerName: string
    channel: string
    orderedOn: string
    dueOn: string
    items: OrderFormItemValues[]
    presets: OrderFormPresetValues[]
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
        // แถวที่อ้างสูตรซึ่งไม่อยู่ในรายการสูตรของออเดอร์ (ข้อมูลก่อน B4b) นับเป็นสั่งเดี่ยว
        items: order && order.items.length > 0
            ? order.items.map((item) => ({
                productId: item.productId,
                productAttributeId: item.productAttributeId ?? "",
                ballCount: String(item.ballCount),
                presetId: order.presets.some((preset) => preset.presetId === item.presetId) ? item.presetId ?? "" : "",
            }))
            : [emptyItemRow],
        presets: (order?.presets ?? []).map((preset) => ({presetId: preset.presetId, quantity: String(preset.quantity)})),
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
    /^(customerName|channel|orderedOn|dueOn|items|presets|packs|itemsAmount|shippingAmount|note)$|^items\.\d+\.(productId|ballCount)$|^packs\.\d+\.quantity$/.test(path)

// B4b — สูตรที่เลือกได้: ที่ใช้ได้ตอนนี้ (เติม/เปลี่ยนจำนวนได้) + สูตรที่อยู่ในออเดอร์เดิมแต่ปิดแล้ว (คงไว้/เอาออกได้ เติมใหม่ไม่ได้ — items = null)
export interface PresetChoice {
    id: string
    name: string
    packTypeId: string | null
    items: { productId: string; productAttributeId: string | null; ballCount: number }[] | null
    closed: boolean
}

export function presetChoices(options: OrderCatalogOptions, order: IResponseOrder | null): PresetChoice[] {
    const choices: PresetChoice[] = options.presets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        packTypeId: preset.packTypeId,
        items: preset.items.map(({productId, productAttributeId, ballCount}) => ({productId, productAttributeId, ballCount})),
        closed: false,
    }))
    for (const preset of order?.presets ?? []) {
        if (!choices.some((choice) => choice.id === preset.presetId)) {
            choices.push({id: preset.presetId, name: preset.presetName, packTypeId: null, items: null, closed: true})
        }
    }
    return choices
}

type PresetFormState = Pick<OrderFormValues, "items" | "presets" | "packs">

// B4b — ตั้งจำนวนแพ็กของสูตร (0 = เอาสูตรออก): เติมแถวของสูตรใหม่ทับที่แก้ไว้ · แพ็กปรับตามส่วนต่าง (ไม่ต่ำกว่า 0) · แถวสั่งเดี่ยวไม่แตะ
// (ตัดเฉพาะแถวสั่งเดี่ยวที่ว่างเปล่า) · สูตรที่ปิดแล้ว (items = null) เติมใหม่ไม่ได้ — ไม่ทำอะไร นอกจากเอาออก
export function withPresetQuantity(values: PresetFormState, preset: PresetChoice, quantity: number): PresetFormState {
    const target = Math.max(0, Math.floor(quantity) || 0)
    if (target > 0 && !preset.items) return values
    const current = Number(values.presets.find((entry) => entry.presetId === preset.id)?.quantity) || 0
    const others = values.presets.filter((entry) => entry.presetId !== preset.id)
    const presets = target === 0
        ? others
        : current > 0
            ? values.presets.map((entry) => (entry.presetId === preset.id ? {...entry, quantity: String(target)} : entry))
            : [...others, {presetId: preset.id, quantity: String(target)}]
    const rows: OrderFormItemValues[] = target > 0 && preset.items
        ? preset.items.map((item) => ({
            productId: item.productId,
            productAttributeId: item.productAttributeId ?? "",
            ballCount: String(item.ballCount * target),
            presetId: preset.id,
        }))
        : []
    const kept = values.items.filter((item) => item.presetId !== preset.id && (item.presetId || item.productId || item.ballCount))
    const items = [...kept, ...rows]
    const delta = target - current
    const packs = preset.packTypeId && delta !== 0
        ? values.packs.map((pack) => (pack.packTypeId === preset.packTypeId
            ? {...pack, quantity: String(Math.max(0, (Number(pack.quantity) || 0) + delta))}
            : pack))
        : values.packs
    return {items: items.length > 0 || presets.length > 0 ? items : [emptyItemRow], presets, packs}
}

// B4b — แยกแถวของออเดอร์เป็น "สั่งตามสูตร" (ต่อสูตร) กับ "สั่งแยกเดี่ยว" — ใช้บนการ์ดออเดอร์
export function groupOrderLines(order: IResponseOrder) {
    const presetIds = new Set(order.presets.map((preset) => preset.presetId))
    return {
        presets: order.presets.map((preset) => ({...preset, items: order.items.filter((item) => item.presetId === preset.presetId)})),
        singles: order.items.filter((item) => !item.presetId || !presetIds.has(item.presetId)),
    }
}

// B6 ข้อ 8 — แถวนี้เป็นแถวสุดท้ายของสูตรในออเดอร์ไหม (ลบแล้วต้องเอาสูตรออกด้วย ไม่ให้เหลือ "สูตร × n · 0 ลูก")
// สูตรที่ไม่อยู่ใน presetIds = แถวสั่งเดี่ยว (นับเป็นแถวของสูตรไม่ได้)
export function isLastPresetRow(items: { presetId?: string }[], presetIds: Set<string>, index: number): boolean {
    const presetId = items[index]?.presetId
    if (!presetId || !presetIds.has(presetId)) return false
    return items.filter((item) => item.presetId === presetId).length === 1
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
        presets: values.presets.map((preset) => ({presetId: preset.presetId, quantity: preset.quantity})),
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
