"use client"

import {useEffect, useMemo, useRef} from "react"
import {useFieldArray, useForm, useWatch} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {t} from "i18next"
import {Loader2, Plus, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {Input} from "@/components/ui/input"
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select"
import {MessageKeyMap} from "@/messages"
import {useFormAction} from "@/hooks/useFormAction"
import {IResponseProduct} from "@/server/catalog/applications/dto/product.dto"
import {IResponsePackType} from "@/server/catalog/applications/dto/packType.dto"
import {IResponsePreset, PresetForm, PresetFormSchema} from "@/server/catalog/applications/dto/preset.dto"
import {presetCreateAction} from "@/server/catalog/infrastructure/actions/presetCreate.action"
import {presetUpdateAction} from "@/server/catalog/infrastructure/actions/presetUpdate.action"
import {presetProblems} from "@/server/catalog/domain/services/presetValidity.service"

const text = MessageKeyMap.content
const emptyRow = {productId: "", productAttributeId: "", ballCount: ""}

interface PresetEditorDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    preset: IResponsePreset | null // null = เพิ่มใหม่
    packTypes: IResponsePackType[] // เฉพาะที่เปิดอยู่
    products: IResponseProduct[] // เฉพาะที่เปิดอยู่ พร้อมไส้ที่เปิดอยู่
    onSuccess: () => void
}

// B3 — ตัวแก้สูตร: ชื่อ · แพ็ก → แถว (แป้ง → ไส้ของแป้งนั้น → จำนวนลูก) · ยอดสด "x / ขนาดแพ็ก ลูก" · ⭐ บันทึกได้เมื่อเท่ากันพอดี
// แก้สูตรที่ "ต้องแก้": แถวที่แป้ง/ไส้ถูกปิด/ลบจะขึ้นว่างให้เลือกใหม่ (ดรอปดาวน์มีเฉพาะที่เปิดอยู่) — server ตรวจซ้ำทุกกติกา
export function PresetEditorDialog({open, onOpenChange, preset, packTypes, products, onSuccess}: PresetEditorDialogProps) {
    const form = useForm<PresetForm>({
        resolver: zodResolver(PresetFormSchema),
        mode: "onBlur",
        defaultValues: {name: "", packTypeId: "", items: [emptyRow]},
    })
    const {fields, append, remove} = useFieldArray({control: form.control, name: "items"})
    const packTypeId = useWatch({control: form.control, name: "packTypeId"})
    const items = useWatch({control: form.control, name: "items"})
    const packSize = packTypes.find((packType) => packType.id === packTypeId)?.ballCount ?? null
    const total = useMemo(() => (items ?? []).reduce((sum, item) => sum + (Number(item?.ballCount) || 0), 0), [items])
    const isBalanced = packSize !== null && total === packSize
    const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])

    // review L2 — กติกาเดียวกับ server (presetProblems) ตรวจสดต่อแถว: แป้งที่มีไส้ต้องเลือกไส้ · คู่แป้ง/ไส้ซ้ำ
    const rowHints = useMemo(() => {
        const hints = new Map<number, string>()
        const filled = (items ?? []).map((item, index) => ({item, index})).filter(({item}) => item?.productId)
        const problems = presetProblems(
            filled.map(({item}) => ({productId: item.productId, productAttributeId: item.productAttributeId || null, ballCount: Number(item.ballCount) || 0})),
            null,
            products.map((product) => ({id: product.id, isActive: true, attributes: product.attributes.map((a) => ({id: a.id, isActive: true}))})),
        )
        const seen = new Set<string>()
        for (const {item, index} of filled) {
            const pair = `${item.productId}:${item.productAttributeId}`
            if (seen.has(pair)) hints.set(index, t(MessageKeyMap.error.presetDuplicateItem))
            seen.add(pair)
            if (!item.productAttributeId && problems.some((p) => p.code === 'ATTRIBUTE_REQUIRED' && p.productId === item.productId)) {
                hints.set(index, t(MessageKeyMap.error.presetAttributeRequired))
            }
        }
        return hints
    }, [items, products])

    // review L3 — แก้ชื่ออย่างเดียว (แพ็ก/รายการเหมือนตอนเปิด) = ส่งแค่ชื่อ: สูตรที่ "ต้องแก้" เปลี่ยนชื่อได้โดยไม่ต้องแก้เนื้อสูตร
    const openedContent = useRef("")
    const contentKey = JSON.stringify({packTypeId, items})
    const renameOnly = preset !== null && contentKey === openedContent.current
    const canSave = renameOnly || (isBalanced && rowHints.size === 0)

    const {isLoading, onSubmit} = useFormAction<PresetForm>(
        (values) => {
            if (preset && renameOnly) return presetUpdateAction({id: preset.id, name: values.name})
            const parsed = PresetFormSchema.parse(values)
            const command = {
                name: parsed.name,
                packTypeId: parsed.packTypeId,
                items: parsed.items.map((item) => ({
                    productId: item.productId,
                    productAttributeId: item.productAttributeId || null,
                    ballCount: item.ballCount,
                })),
            }
            return preset ? presetUpdateAction({id: preset.id, ...command}) : presetCreateAction(command)
        },
        () => {
            onOpenChange(false)
            onSuccess()
        },
        t(text.productPageSaved),
    )

    // review L1 — reset เฉพาะตอนเปิด/เปลี่ยนสูตร (router.refresh ระหว่างแก้ไม่ล้างค่าที่กรอก) — ตัวเลือกอ่านผ่าน ref
    const optionsRef = useRef({packTypes, productById})
    optionsRef.current = {packTypes, productById}
    useEffect(() => {
        if (!open) return
        const {packTypes, productById} = optionsRef.current
        const knownPack = packTypes.some((packType) => packType.id === preset?.packTypeId)
        const values = {
            name: preset?.name ?? "",
            packTypeId: knownPack ? preset!.packTypeId : "",
            items: preset && preset.items.length > 0
                ? preset.items.map((item) => {
                    const product = productById.get(item.productId)
                    const attributeOk = !!product?.attributes.some((attribute) => attribute.id === item.productAttributeId)
                    return {
                        productId: product ? item.productId : "",
                        productAttributeId: product && attributeOk ? item.productAttributeId ?? "" : "",
                        ballCount: String(item.ballCount),
                    }
                })
                : [emptyRow],
        }
        form.reset(values)
        openedContent.current = JSON.stringify({packTypeId: values.packTypeId, items: values.items})
    }, [open, preset, form])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>{preset ? t(text.presetPageEditTitle) : t(text.presetPageAddTitle)}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField
                            control={form.control}
                            name="name"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{t(text.presetPageName)}</FormLabel>
                                    <FormControl>
                                        <Input {...field} placeholder={t(text.presetPageNamePlaceholder)}/>
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="packTypeId"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{t(text.presetPagePackType)}</FormLabel>
                                    <Select value={field.value} onValueChange={field.onChange}>
                                        <FormControl>
                                            <SelectTrigger className="w-full">
                                                <SelectValue placeholder={t(text.presetPagePackTypePlaceholder)}/>
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {packTypes.map((packType) => (
                                                <SelectItem key={packType.id} value={packType.id}>
                                                    {packType.name} ({packType.ballCount} {t(text.presetPageBallUnit)})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />

                        <div className="space-y-3">
                            {fields.map((row, index) => {
                                const product = productById.get(items?.[index]?.productId ?? "")
                                const hasAttributes = (product?.attributes.length ?? 0) > 0
                                return (
                                    <div key={row.id} className="space-y-2 rounded-md border p-3">
                                        <div className="flex items-start gap-2">
                                            <FormField
                                                control={form.control}
                                                name={`items.${index}.productId`}
                                                render={({field}) => (
                                                    <FormItem className="min-w-0 flex-1">
                                                        <FormLabel className="sr-only">{t(text.presetPageProduct)}</FormLabel>
                                                        <Select value={field.value} onValueChange={(value) => {
                                                            field.onChange(value)
                                                            form.setValue(`items.${index}.productAttributeId`, "")
                                                        }}>
                                                            <FormControl>
                                                                <SelectTrigger className="w-full">
                                                                    <SelectValue placeholder={t(text.presetPageProductPlaceholder)}/>
                                                                </SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                {products.map((option) => (
                                                                    <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage/>
                                                    </FormItem>
                                                )}
                                            />
                                            <Button type="button" size="icon" variant="ghost" aria-label={t(text.presetPageRemoveRow)}
                                                    disabled={fields.length === 1} onClick={() => remove(index)}>
                                                <Trash2 className="h-4 w-4 text-destructive"/>
                                            </Button>
                                        </div>
                                        <div className="flex gap-2">
                                            {hasAttributes ? (
                                                <FormField
                                                    control={form.control}
                                                    name={`items.${index}.productAttributeId`}
                                                    render={({field}) => (
                                                        <FormItem className="min-w-0 flex-1">
                                                            <FormLabel className="sr-only">{t(text.presetPageAttribute)}</FormLabel>
                                                            <Select value={field.value} onValueChange={field.onChange}>
                                                                <FormControl>
                                                                    <SelectTrigger className="w-full">
                                                                        <SelectValue placeholder={t(text.presetPageAttributePlaceholder)}/>
                                                                    </SelectTrigger>
                                                                </FormControl>
                                                                <SelectContent>
                                                                    {product!.attributes.map((attribute) => (
                                                                        <SelectItem key={attribute.id} value={attribute.id}>{attribute.name}</SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                        </FormItem>
                                                    )}
                                                />
                                            ) : (
                                                <p className="flex min-w-0 flex-1 items-center text-sm text-muted-foreground">
                                                    {product ? t(text.presetPageNoAttribute) : ""}
                                                </p>
                                            )}
                                            <FormField
                                                control={form.control}
                                                name={`items.${index}.ballCount`}
                                                render={({field}) => (
                                                    <FormItem className="w-24 shrink-0">
                                                        <FormLabel className="sr-only">{t(text.presetPageBallCount)}</FormLabel>
                                                        <FormControl>
                                                            <Input {...field} value={String(field.value ?? "")} type="number" inputMode="numeric" min={1}
                                                                   placeholder={t(text.presetPageBallCount)}/>
                                                        </FormControl>
                                                        <FormMessage/>
                                                    </FormItem>
                                                )}
                                            />
                                        </div>
                                        {rowHints.has(index) && <p className="text-sm text-destructive">{rowHints.get(index)}</p>}
                                    </div>
                                )
                            })}
                            <Button type="button" variant="outline" className="w-full" onClick={() => append(emptyRow)}>
                                <Plus className="mr-1 h-4 w-4"/>{t(text.presetPageAddRow)}
                            </Button>
                        </div>

                        <div className={`rounded-md px-3 py-2 text-sm ${isBalanced || renameOnly ? "bg-muted text-foreground" : "bg-destructive/10 text-destructive"}`}
                             aria-live="polite">
                            <p className="font-medium">
                                {t(text.presetPageTotal)} {total} / {packSize ?? "–"} {t(text.presetPageBallUnit)}
                            </p>
                            {!isBalanced && !renameOnly && <p className="text-xs">{t(text.presetPageTotalHint)}</p>}
                        </div>

                        <DialogFooter className="flex-col gap-2 sm:flex-row">
                            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)} disabled={isLoading}>
                                {t(text.productPageCancel)}
                            </Button>
                            <Button type="submit" className="w-full sm:w-auto" disabled={isLoading || !canSave}>
                                {isLoading && <Loader2 className="mr-1 h-4 w-4 animate-spin"/>}
                                {t(text.productPageSave)}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    )
}
