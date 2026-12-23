"use client"

import {useEffect, useMemo, useRef, useState} from "react"
import {useFieldArray, useForm, useWatch} from "react-hook-form"
import {toast} from "sonner"
import {t} from "i18next"
import {Loader2, Minus, Plus, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {Textarea} from "@/components/ui/textarea"
import {MessageKeyMap} from "@/messages"
import {useFormAction} from "@/hooks/useFormAction"
import {cn} from "@/server/share/libs/helper"
import {IResponseOrder, ORDER_CHANNELS, OrderFormSchema, OrderFormOutput} from "@/server/order/applications/dto/order.dto"
import {OrderCatalogOptions} from "@/server/order/domain/contracts/catalogOrderOptions.repository"
import {orderTotalAmount} from "@/server/order/domain/services/orderComposition.service"
import {orderCreateAction} from "@/server/order/infrastructure/actions/orderCreate.action"
import {orderUpdateAction} from "@/server/order/infrastructure/actions/orderUpdate.action"
import {
    emptyItemRow,
    formatBaht,
    initialFormValues,
    isLastPresetRow,
    isShownErrorPath,
    OrderFormValues,
    packChoices,
    PresetChoice,
    presetChoices,
    productChoices,
    withPresetQuantity,
    syncPackValues,
    toOrderInput,
} from "@/components/order/orderFormValues"

const text = MessageKeyMap.content
const selectClass = "border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm dark:bg-input/30"

interface OrderFormProps {
    options: OrderCatalogOptions
    today: string
    editing: IResponseOrder | null // null = ออเดอร์ใหม่
    onDone: () => void // บันทึกสำเร็จ / เลิกแก้
}

// B4 — ฟอร์มกรอกออเดอร์ (แท็บ 1) — docs/feature/bakery/B4-order-entry.md กติกา 1–8
// B4b — 3 ส่วน: สั่งตามสูตร (การ์ดต่อสูตร × จำนวนแพ็ก + แถวของสูตร) · สั่งแบบแยกเดี่ยว · สรุปรวม (ยอดลูกจากสูตร + เดี่ยว · แพ็ก) — docs/crumb/B4b-ORDER-PRESET-HANDOFF.md
// สูตร × จำนวน → เติมแถว + แพ็ก แล้วแก้ทีละแถวต่อได้ · ยอดลูก/แพ็กใส่ได้แสดงสด (ไม่บังคับให้เท่ากัน — กติกา 6) · server ตรวจซ้ำทุกกติกา
// ใช้ <select> ของ browser (มือถือเปิดตัวเลือกของเครื่อง กดง่ายกว่า) · แก้ออเดอร์ใช้ฟอร์มเดียวกัน
export function OrderForm({options, today, editing, onDone}: OrderFormProps) {
    const packs = useMemo(() => packChoices(options, editing), [options, editing])
    const products = useMemo(() => productChoices(options, editing), [options, editing])
    const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])
    const presetList = useMemo(() => presetChoices(options, editing), [options, editing])
    const presetById = useMemo(() => new Map(presetList.map((preset) => [preset.id, preset])), [presetList])
    const form = useForm<OrderFormValues>({mode: "onBlur", defaultValues: initialFormValues(today, packs, editing)})
    const {fields, append, remove, replace} = useFieldArray({control: form.control, name: "items"})
    const {fields: packFields} = useFieldArray({control: form.control, name: "packs"})
    const packById = useMemo(() => new Map(packs.map((pack) => [pack.id, pack])), [packs])
    const values = useWatch({control: form.control}) as OrderFormValues
    const [presetPick, setPresetPick] = useState("")
    const [presetQuantity, setPresetQuantity] = useState("1")
    const rootRef = useRef<HTMLDivElement>(null)

    // reset เฉพาะตอนเริ่มแก้/เลิกแก้ (router.refresh ระหว่างกรอกไม่ล้างค่าที่กรอก) — ตัวเลือกอ่านผ่าน ref
    const latest = useRef({today, packs})
    latest.current = {today, packs}
    useEffect(() => {
        form.reset(initialFormValues(latest.current.today, latest.current.packs, editing))
        if (editing) rootRef.current?.scrollIntoView({behavior: "smooth", block: "start"})
    }, [editing, form])

    // review M2 — มีชนิดแพ็กเพิ่มหลัง router.refresh() → ต่อท้ายในฟอร์ม (ค่าที่กรอกไว้ยังผูกกับ packTypeId เดิม)
    useEffect(() => {
        const next = syncPackValues(form.getValues("packs"), packs)
        if (next) form.setValue("packs", next)
    }, [packs, form])

    // B4b — ลูกจากสูตร = แถวที่อ้างสูตรที่เติมอยู่ · ที่เหลือ = สั่งเดี่ยว
    const presetEntries = values.presets ?? []
    const presetIds = new Set(presetEntries.map((entry) => entry.presetId))
    const ballsOf = (predicate: (presetId: string) => boolean) => (values.items ?? [])
        .filter((item) => predicate(item?.presetId ?? ""))
        .reduce((sum, item) => sum + (Number(item?.ballCount) || 0), 0)
    const presetBalls = ballsOf((presetId) => presetId !== "" && presetIds.has(presetId))
    const singleBalls = ballsOf((presetId) => presetId === "" || !presetIds.has(presetId))
    const totalBalls = presetBalls + singleBalls
    const capacity = (values.packs ?? []).reduce((sum, pack) => {
        const choice = packById.get(pack?.packTypeId ?? "")
        return sum + (choice ? choice.ballCount * (Number(pack?.quantity) || 0) : 0)
    }, 0)
    const total = orderTotalAmount(Number(values.itemsAmount) || 0, Number(values.shippingAmount) || 0)

    const {isLoading, onSubmit} = useFormAction<OrderFormOutput>(
        (command) => (editing ? orderUpdateAction({id: editing.id, ...command}) : orderCreateAction(command)),
        () => {
            form.reset(initialFormValues(today, packChoices(options, null), null))
            onDone()
        },
        t(text.orderEntrySaved),
    )

    // ตรวจด้วย schema เดียวกับ server ก่อนส่ง — ไม่ผ่าน = ขึ้นข้อความใต้ช่อง ไม่เรียก action
    const submit = form.handleSubmit(async (formValues) => {
        form.clearErrors()
        const {itemRows, ...input} = toOrderInput(formValues)
        const parsed = OrderFormSchema.safeParse(input)
        if (!parsed.success) {
            const hidden: string[] = []
            for (const issue of parsed.error.issues) {
                // review M4 — index ของ items ใน schema (ตัดแถวว่างแล้ว) → index ของแถวในฟอร์ม
                const segments = issue.path.map(String)
                if (segments[0] === "items" && segments.length > 1) segments[1] = String(itemRows[Number(segments[1])] ?? segments[1])
                const path = segments.join(".")
                if (isShownErrorPath(path)) form.setError(path as never, {message: issue.message})
                else hidden.push(issue.message)
            }
            if (hidden.length > 0) toast.error(t(hidden[0]))
            return
        }
        await onSubmit(parsed.data)
    })

    const errorOf = (path: string) => {
        const error = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], form.formState.errors) as
            { message?: string } | undefined
        return error?.message ? <p className="text-sm text-destructive">{t(error.message)}</p> : null
    }

    // B4b — เปลี่ยนจำนวนแพ็กของสูตร (0 = เอาออก): เติมแถวของสูตรใหม่ทับที่แก้ไว้ · แพ็กปรับตามส่วนต่าง
    const changePreset = (preset: PresetChoice, quantity: number) => {
        const next = withPresetQuantity(form.getValues(), preset, quantity)
        replace(next.items)
        form.setValue("presets", next.presets)
        form.setValue("packs", next.packs)
    }

    // เติมสูตรเดิมซ้ำ = เพิ่มจำนวนแพ็กของสูตรนั้น (1 สูตร/ออเดอร์)
    const applyPreset = () => {
        const preset = presetById.get(presetPick)
        const quantity = Number(presetQuantity)
        if (!preset || preset.closed || !Number.isInteger(quantity) || quantity <= 0) return
        const current = Number(form.getValues("presets").find((entry) => entry.presetId === preset.id)?.quantity) || 0
        changePreset(preset, current + quantity)
    }

    // B6 ข้อ 8 — ลบแถวสุดท้ายของสูตร = เอาสูตรออกทั้งสูตร (withPresetQuantity(..., 0) — แพ็กลดตามส่วนต่าง) ไม่เหลือสูตรไร้แถว
    const removeRow = (index: number) => {
        const presetId = form.getValues("items")[index]?.presetId
        const choice = presetId ? presetById.get(presetId) : undefined
        if (choice && isLastPresetRow(form.getValues("items"), presetIds, index)) changePreset(choice, 0)
        else remove(index)
    }

    const renderRow = (row: { id: string }, index: number) => {
        const product = productById.get(values.items?.[index]?.productId ?? "")
        const attributes = product?.attributes ?? []
        return (
            <div key={row.id} data-testid="order-item-row" className="space-y-2 rounded-md border bg-background p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_7rem_auto]">
                    <select aria-label={t(text.orderEntryProduct)} className={selectClass}
                            {...form.register(`items.${index}.productId`, {
                                onChange: () => form.setValue(`items.${index}.productAttributeId`, ""),
                            })}>
                        <option value="">{t(text.orderEntryProductPlaceholder)}</option>
                        {products.map((option) => (
                            <option key={option.id} value={option.id}>
                                {option.name}{option.closed ? ` ${t(text.orderEntryClosedOption)}` : ""}
                            </option>
                        ))}
                    </select>
                    <select aria-label={t(text.orderEntryAttribute)} className={selectClass} disabled={attributes.length === 0}
                            {...form.register(`items.${index}.productAttributeId`)}>
                        <option value="">{attributes.length === 0 ? t(text.orderEntryNoAttribute) : t(text.orderEntryAttributePlaceholder)}</option>
                        {attributes.map((attribute) => (
                            <option key={attribute.id} value={attribute.id}>
                                {attribute.name}{attribute.closed ? ` ${t(text.orderEntryClosedOption)}` : ""}
                            </option>
                        ))}
                    </select>
                    <Input type="number" inputMode="numeric" min={1} aria-label={t(text.orderEntryBallCount)}
                           placeholder={t(text.orderEntryBallCount)} {...form.register(`items.${index}.ballCount`)}/>
                    <Button type="button" variant="ghost" size="icon" aria-label={t(text.orderEntryRemoveRow)} onClick={() => removeRow(index)}>
                        <Trash2 className="h-4 w-4"/>
                    </Button>
                </div>
                {errorOf(`items.${index}.productId`)}
                {errorOf(`items.${index}.ballCount`)}
            </div>
        )
    }
    const singleRows = fields.map((row, index) => ({row, index})).filter(({row}) => !row.presetId || !presetIds.has(row.presetId))

    return (
        <Card ref={rootRef} className="scroll-mt-20">
            <CardHeader>
                <CardTitle>{editing ? t(text.orderEntryEditTitle) : t(text.orderEntryNewTitle)}</CardTitle>
            </CardHeader>
            <CardContent>
                <form data-testid="order-form" noValidate onSubmit={submit} className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="order-customerName">{t(text.orderEntryCustomerName)}</Label>
                            <Input id="order-customerName" autoComplete="off" placeholder={t(text.orderEntryCustomerNamePlaceholder)} {...form.register("customerName")}/>
                            {errorOf("customerName")}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="order-channel">{t(text.orderEntryChannel)}</Label>
                            <select id="order-channel" className={selectClass} {...form.register("channel")}>
                                {ORDER_CHANNELS.map((channel) => (
                                    <option key={channel} value={channel}>{t(text[`orderEntryChannel${channel}`])}</option>
                                ))}
                            </select>
                            {errorOf("channel")}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="order-orderedOn">{t(text.orderEntryOrderedOn)}</Label>
                            <Input id="order-orderedOn" type="date" {...form.register("orderedOn")}/>
                            {errorOf("orderedOn")}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="order-dueOn">{t(text.orderEntryDueOn)}</Label>
                            <Input id="order-dueOn" type="date" {...form.register("dueOn")}/>
                            {errorOf("dueOn")}
                        </div>
                    </div>

                    <section className="space-y-3 rounded-md border p-3">
                        <p className="text-sm font-semibold">{t(text.orderEntryPresetSection)}</p>
                        <Label htmlFor="order-presetPick">{t(text.orderEntryPreset)}</Label>
                        {options.presets.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t(text.orderEntryNoPreset)}</p>
                        ) : (
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <select id="order-presetPick" name="presetPick" className={cn(selectClass, "sm:flex-1")} value={presetPick}
                                        onChange={(event) => setPresetPick(event.target.value)}>
                                    <option value="">{t(text.orderEntryPresetPlaceholder)}</option>
                                    {options.presets.map((preset) => (
                                        <option key={preset.id} value={preset.id}>{preset.name}</option>
                                    ))}
                                </select>
                                <Input name="presetQuantity" type="number" inputMode="numeric" min={1} className="sm:w-28"
                                       aria-label={t(text.orderEntryPresetQuantity)} value={presetQuantity}
                                       onChange={(event) => setPresetQuantity(event.target.value)}/>
                                <Button type="button" variant="secondary" onClick={applyPreset} disabled={!presetPick}>
                                    {t(text.orderEntryPresetApply)}
                                </Button>
                            </div>
                        )}
                        {presetEntries.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t(text.orderEntryPresetEmpty)}</p>
                        ) : presetEntries.map((entry) => {
                            const choice = presetById.get(entry.presetId)
                            const quantity = Number(entry.quantity) || 0
                            const rows = fields.map((row, index) => ({row, index})).filter(({row}) => row.presetId === entry.presetId)
                            const balls = rows.reduce((sum, {index}) => sum + (Number(values.items?.[index]?.ballCount) || 0), 0)
                            return (
                                <div key={entry.presetId} data-testid="order-preset-card" className="space-y-2 rounded-md border bg-muted/30 p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-medium">{t(text.orderEntryPresetCardTitle, {name: choice?.name ?? "", quantity})}</p>
                                            <p className="text-sm text-muted-foreground">{t(text.orderEntryPresetCardBalls, {balls})}</p>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <Button type="button" variant="outline" size="icon" aria-label={t(text.orderEntryPresetDecrease)}
                                                    disabled={!choice || quantity <= 1} onClick={() => choice && changePreset(choice, quantity - 1)}>
                                                <Minus className="h-4 w-4"/>
                                            </Button>
                                            <Button type="button" variant="outline" size="icon" aria-label={t(text.orderEntryPresetIncrease)}
                                                    disabled={!choice || choice.closed} onClick={() => choice && changePreset(choice, quantity + 1)}>
                                                <Plus className="h-4 w-4"/>
                                            </Button>
                                            <Button type="button" variant="ghost" size="icon" aria-label={t(text.orderEntryPresetRemove)}
                                                    disabled={!choice} onClick={() => choice && changePreset(choice, 0)}>
                                                <Trash2 className="h-4 w-4"/>
                                            </Button>
                                        </div>
                                    </div>
                                    {choice?.closed && <p className="text-sm text-muted-foreground">{t(text.orderEntryPresetClosedNote)}</p>}
                                    {rows.map(({row, index}) => renderRow(row, index))}
                                </div>
                            )
                        })}
                        {errorOf("presets")}
                    </section>

                    <section className="space-y-3 rounded-md border p-3">
                        <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold">{t(text.orderEntrySingleSection)}</p>
                            <p className="text-sm text-muted-foreground">{t(text.orderEntrySingleBalls, {balls: singleBalls})}</p>
                        </div>
                        {singleRows.map(({row, index}) => renderRow(row, index))}
                        {errorOf("items")}
                        <Button type="button" variant="outline" size="sm" onClick={() => append(emptyItemRow)}>
                            <Plus className="mr-1 h-4 w-4"/>{t(text.orderEntryAddRow)}
                        </Button>
                    </section>

                    <section className="space-y-3 rounded-md border p-3">
                        <p className="text-sm font-semibold">{t(text.orderEntrySummarySection)}</p>
                        <p className="text-sm font-medium">{t(text.orderEntryPacks)}</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {packFields.map((row, index) => {
                                const pack = packById.get(row.packTypeId)
                                if (!pack) return null
                                return (
                                    <div key={row.id} className="space-y-1 rounded-md border p-2">
                                        <div className="flex items-center gap-2">
                                            <label htmlFor={`order-pack-${pack.id}`} className="min-w-0 flex-1 text-sm">
                                                {pack.name} <span className="text-muted-foreground">({pack.ballCount} {t(text.presetPageBallUnit)})</span>
                                                {pack.closed && <span className="text-muted-foreground"> {t(text.orderEntryClosedOption)}</span>}
                                            </label>
                                            <Input id={`order-pack-${pack.id}`} type="number" inputMode="numeric" min={0} className="w-24"
                                                   aria-label={pack.name} placeholder="0" {...form.register(`packs.${index}.quantity`)}/>
                                        </div>
                                        {errorOf(`packs.${index}.quantity`)}
                                    </div>
                                )
                            })}
                        </div>
                        {errorOf("packs")}

                        <div data-testid="order-ball-summary" className="rounded-md bg-muted px-3 py-2 text-sm">
                            <p className="text-muted-foreground">
                                {t(text.orderEntrySummaryPresetBalls, {balls: presetBalls})} · {t(text.orderEntrySummarySingleBalls, {balls: singleBalls})}
                            </p>
                            <p>{t(text.orderEntryBallSummary, {balls: totalBalls, capacity})}</p>
                            {totalBalls > 0 && capacity > 0 && totalBalls !== capacity && (
                                <p className="text-muted-foreground">{t(text.orderEntryBallMismatch)}</p>
                            )}
                        </div>
                    </section>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="order-itemsAmount">{t(text.orderEntryItemsAmount)}</Label>
                            <Input id="order-itemsAmount" type="number" inputMode="decimal" min={0} step="0.01" {...form.register("itemsAmount")}/>
                            {errorOf("itemsAmount")}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="order-shippingAmount">{t(text.orderEntryShippingAmount)}</Label>
                            <Input id="order-shippingAmount" type="number" inputMode="decimal" min={0} step="0.01" {...form.register("shippingAmount")}/>
                            {errorOf("shippingAmount")}
                        </div>
                    </div>
                    <p data-testid="order-total" className="text-lg font-semibold">{t(text.orderEntryTotal, {amount: formatBaht(total)})}</p>

                    <div className="space-y-1.5">
                        <Label htmlFor="order-note">{t(text.orderEntryNote)}</Label>
                        <Textarea id="order-note" rows={2} placeholder={t(text.orderEntryNotePlaceholder)} {...form.register("note")}/>
                        {errorOf("note")}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                        {editing && (
                            <Button type="button" variant="outline" onClick={onDone} disabled={isLoading}>{t(text.orderEntryCancelEdit)}</Button>
                        )}
                        <Button type="submit" disabled={isLoading}>
                            {isLoading && <Loader2 className="mr-1 h-4 w-4 animate-spin"/>}
                            {editing ? t(text.orderEntrySaveEdit) : t(text.orderEntrySave)}
                        </Button>
                    </div>
                </form>
            </CardContent>
        </Card>
    )
}
