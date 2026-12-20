"use client"

import {FormEvent, useState} from "react"
import {toast} from "sonner"
import {t} from "i18next"
import {ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardHeader} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Switch} from "@/components/ui/switch"
import {Badge} from "@/components/ui/badge"
import DeleteDialog from "@/components/common/dialog/deleteDialog"
import {MessageKeyMap} from "@/messages"
import {handleActionResponse} from "@/server/share/libs/handleActionResponse"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {CatalogNameFormSchema, IResponseProduct, IResponseProductAttribute} from "@/server/catalog/applications/dto/product.dto"
import {productUpdateAction} from "@/server/catalog/infrastructure/actions/productUpdate.action"
import {productMoveAction} from "@/server/catalog/infrastructure/actions/productMove.action"
import {productDeleteAction} from "@/server/catalog/infrastructure/actions/productDelete.action"
import {productAttributeCreateAction} from "@/server/catalog/infrastructure/actions/productAttributeCreate.action"
import {productAttributeUpdateAction} from "@/server/catalog/infrastructure/actions/productAttributeUpdate.action"
import {productAttributeMoveAction} from "@/server/catalog/infrastructure/actions/productAttributeMove.action"
import {productAttributeDeleteAction} from "@/server/catalog/infrastructure/actions/productAttributeDelete.action"
import {CatalogNameDialog} from "@/components/catalog/catalog-name-dialog"

const text = MessageKeyMap.content

type Rename = { kind: "product" } | { kind: "attribute"; attribute: IResponseProductAttribute }
type Removal = { kind: "product" } | { kind: "attribute"; attribute: IResponseProductAttribute }

interface ProductCardProps {
    product: IResponseProduct
    isFirst: boolean
    isLast: boolean
    onChanged: () => void
}

// B2 — การ์ดแป้ง 1 อย่าง: ชื่อ · เปิด/ปิด · ขึ้น/ลง · แก้ชื่อ · ลบ (ยืนยันก่อน) + ไส้ข้างใน + ช่องเพิ่มไส้
// ปุ่มซ่อนตามสิทธิ์ (UX เท่านั้น — server action ตรวจ requiredPermission จริง)
export function ProductCard({product, isFirst, isLast, onChanged}: ProductCardProps) {
    const {hasPermission} = useDashboardProfile()
    const canChange = hasPermission('change_product')
    const canDelete = hasPermission('delete_product')
    const canAdd = hasPermission('add_product')

    const [busy, setBusy] = useState(false)
    const [rename, setRename] = useState<Rename | null>(null)
    const [removal, setRemoval] = useState<Removal | null>(null)
    // review L6 — ข้อความใน dialog ลบใช้รายการล่าสุด ไม่สลับเป็นข้อความ "ลบแป้ง" ระหว่าง animation ปิด
    const [shownRemoval, setShownRemoval] = useState<Removal>({kind: "product"})
    const openRemoval = (target: Removal) => {
        setShownRemoval(target)
        setRemoval(target)
    }
    const [newAttribute, setNewAttribute] = useState("")
    const [attributeError, setAttributeError] = useState<string | null>(null)

    // ทุกปุ่มเรียก action แล้วโหลดหน้าใหม่ (router.refresh) — toast เฉพาะตอน error (เปิด/ปิด/เลื่อน ไม่ต้องเด้งข้อความทุกครั้ง)
    const run = async (call: () => Promise<unknown>, successMessage?: string) => {
        setBusy(true)
        try {
            const response = await call()
            handleActionResponse(response as never, onChanged, successMessage, undefined, successMessage !== undefined)
        } catch {
            // review M1 — action reject (เน็ตหลุด/deploy ระหว่างทาง) ต้องมีข้อความ เหมือน useFormAction
            toast.error(t(MessageKeyMap.error.common))
        } finally {
            setBusy(false)
        }
    }

    const addAttribute = async (event: FormEvent) => {
        event.preventDefault()
        const parsed = CatalogNameFormSchema.safeParse({name: newAttribute})
        if (!parsed.success) {
            setAttributeError(t(parsed.error.issues[0].message))
            return
        }
        setAttributeError(null)
        await run(async () => {
            const response = await productAttributeCreateAction({productId: product.id, name: parsed.data.name})
            if (!(response && typeof response === "object" && "success" in response && response.success === false)) setNewAttribute("")
            return response
        })
    }

    return (
        <Card className={product.isActive ? undefined : "opacity-70"}>
            <CardHeader className="gap-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                        <h2 className="truncate text-lg font-semibold text-foreground">{product.name}</h2>
                        {!product.isActive && <Badge variant="secondary">{t(text.productPageInactive)}</Badge>}
                    </div>
                    <div className="flex items-center gap-1">
                        {canChange && (
                            <>
                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveUp)} disabled={busy || isFirst}
                                        onClick={() => run(() => productMoveAction({id: product.id, direction: "UP"}))}>
                                    <ArrowUp className="h-4 w-4"/>
                                </Button>
                                <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveDown)} disabled={busy || isLast}
                                        onClick={() => run(() => productMoveAction({id: product.id, direction: "DOWN"}))}>
                                    <ArrowDown className="h-4 w-4"/>
                                </Button>
                                <Button size="icon" variant="ghost" aria-label={t(text.productPageRename)} disabled={busy}
                                        onClick={() => setRename({kind: "product"})}>
                                    <Pencil className="h-4 w-4"/>
                                </Button>
                            </>
                        )}
                        {canDelete && (
                            <Button size="icon" variant="ghost" aria-label={t(text.productPageDelete)} disabled={busy}
                                    onClick={() => openRemoval({kind: "product"})}>
                                <Trash2 className="h-4 w-4 text-destructive"/>
                            </Button>
                        )}
                    </div>
                </div>
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={product.isActive} disabled={busy || !canChange}
                            onCheckedChange={(isActive) => run(() => productUpdateAction({id: product.id, isActive}))}/>
                    <span>{product.isActive ? t(text.productPageActive) : t(text.productPageInactiveHint)}</span>
                </label>
            </CardHeader>
            <CardContent className="space-y-3">
                <p className="text-sm font-medium text-foreground">{t(text.productPageAttributeGroup)}</p>
                {product.attributes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t(text.productPageNoAttribute)}</p>
                ) : (
                    <ul className="divide-y rounded-md border">
                        {product.attributes.map((attribute, index) => (
                            <li key={attribute.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                <div className="flex min-w-0 items-center gap-2">
                                    <Switch checked={attribute.isActive} disabled={busy || !canChange}
                                            aria-label={attribute.isActive ? t(text.productPageActive) : t(text.productPageInactive)}
                                            onCheckedChange={(isActive) => run(() => productAttributeUpdateAction({id: attribute.id, isActive}))}/>
                                    <span className={`truncate text-sm ${attribute.isActive ? "text-foreground" : "text-muted-foreground line-through"}`}>
                                        {attribute.name}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1">
                                    {canChange && (
                                        <>
                                            <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveUp)} disabled={busy || index === 0}
                                                    onClick={() => run(() => productAttributeMoveAction({id: attribute.id, direction: "UP"}))}>
                                                <ArrowUp className="h-4 w-4"/>
                                            </Button>
                                            <Button size="icon" variant="ghost" aria-label={t(text.productPageMoveDown)}
                                                    disabled={busy || index === product.attributes.length - 1}
                                                    onClick={() => run(() => productAttributeMoveAction({id: attribute.id, direction: "DOWN"}))}>
                                                <ArrowDown className="h-4 w-4"/>
                                            </Button>
                                            <Button size="icon" variant="ghost" aria-label={t(text.productPageRename)} disabled={busy}
                                                    onClick={() => setRename({kind: "attribute", attribute})}>
                                                <Pencil className="h-4 w-4"/>
                                            </Button>
                                        </>
                                    )}
                                    {canDelete && (
                                        <Button size="icon" variant="ghost" aria-label={t(text.productPageDelete)} disabled={busy}
                                                onClick={() => openRemoval({kind: "attribute", attribute})}>
                                            <Trash2 className="h-4 w-4 text-destructive"/>
                                        </Button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                {canAdd && (
                    <form onSubmit={addAttribute} className="space-y-1">
                        <div className="flex gap-2">
                            <Input value={newAttribute} onChange={(event) => setNewAttribute(event.target.value)}
                                   placeholder={t(text.productPageAttributeNamePlaceholder)} aria-label={t(text.productPageAttributeName)}
                                   disabled={busy}/>
                            <Button type="submit" variant="outline" disabled={busy} className="shrink-0">
                                {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin"/> : <Plus className="mr-1 h-4 w-4"/>}
                                {t(text.productPageAddAttribute)}
                            </Button>
                        </div>
                        {attributeError && <p className="text-sm text-destructive">{attributeError}</p>}
                    </form>
                )}
            </CardContent>

            <CatalogNameDialog
                open={rename !== null}
                onOpenChange={(open) => !open && setRename(null)}
                title={rename?.kind === "attribute" ? t(text.productPageRenameAttributeTitle) : t(text.productPageRenameProductTitle)}
                label={rename?.kind === "attribute" ? t(text.productPageAttributeName) : t(text.productPageProductName)}
                placeholder={rename?.kind === "attribute" ? t(text.productPageAttributeNamePlaceholder) : t(text.productPageProductNamePlaceholder)}
                defaultName={rename?.kind === "attribute" ? rename.attribute.name : product.name}
                submit={(name) => rename?.kind === "attribute"
                    ? productAttributeUpdateAction({id: rename.attribute.id, name})
                    : productUpdateAction({id: product.id, name})}
                onSuccess={onChanged}
            />

            <DeleteDialog
                open={removal !== null}
                onOpenChange={(open) => !open && setRemoval(null)}
                item={shownRemoval.kind === "attribute" ? {id: shownRemoval.attribute.id, name: shownRemoval.attribute.name} : {id: product.id, name: product.name}}
                isDeleting={busy}
                title={shownRemoval.kind === "attribute" ? t(text.productPageDeleteAttributeTitle) : t(text.productPageDeleteProductTitle)}
                description={shownRemoval.kind === "attribute" ? t(text.productPageDeleteAttributeMessage) : t(text.productPageDeleteProductMessage)}
                onConfirm={() => {
                    const target = removal
                    if (!target) return
                    void run(
                        () => target.kind === "attribute" ? productAttributeDeleteAction(target.attribute.id) : productDeleteAction(product.id),
                        t(MessageKeyMap.success.delete),
                    )
                }}
            />
        </Card>
    )
}
