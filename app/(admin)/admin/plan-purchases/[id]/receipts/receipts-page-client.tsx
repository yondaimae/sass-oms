"use client"

import {useState} from "react"
import Link from "next/link"
import {useRouter} from "next/navigation"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {z} from "zod"
import {toast} from "sonner"
import {ArrowLeft, FilePlus2, XCircle} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Badge} from "@/components/ui/badge"
import {Card, CardContent} from "@/components/ui/card"
import {Textarea} from "@/components/ui/textarea"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {useFormAction} from "@/hooks/useFormAction"
import {adminTenantPlanReceiptVoidAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanReceiptVoid.action"
import {adminTenantPlanReceiptReissueAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanReceiptReissue.action"
import type {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {PLAN_PURCHASE_TEXT_MAX} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto"
import {PlanReceiptSheet} from "@/app/(dashboard)/settings/plan/components/PlanReceiptSheet"
import {formatThaiDate} from "@/app/(dashboard)/settings/plan/components/thaiDate"

interface ReceiptsPageClientProps {
    purchaseId: string
    receipts: PlanReceipt[] // ใบล่าสุดก่อน
    loadError?: string
}

const voidSchema = z.object({reason: z.string().trim().min(1, "กรุณาระบุเหตุผล")})
type VoidFormValues = z.infer<typeof voidSchema>

// D4 — ยกเลิกใบเสร็จได้ (เก็บไว้พร้อมเหตุผล ไม่ลบ) แล้วออกใบใหม่แทน — แผนของลูกค้าไม่เปลี่ยนทั้งสองกรณี
// docs/feature/tenant/plan-purchase-receipt.md
export function ReceiptsPageClient({purchaseId, receipts, loadError}: ReceiptsPageClientProps) {
    const router = useRouter()
    const [selectedId, setSelectedId] = useState<string | null>(receipts[0]?.id ?? null)
    const [voiding, setVoiding] = useState<PlanReceipt | null>(null)
    const [isReissuing, setIsReissuing] = useState(false)
    const selected = receipts.find((receipt) => receipt.id === selectedId) ?? null
    const canReissue = receipts.length > 0 && receipts.every((receipt) => receipt.voidedAt !== null)
    const receiptNoById = new Map(receipts.map((receipt) => [receipt.id, receipt.receiptNo]))

    const reissue = async () => {
        setIsReissuing(true)
        try {
            const res = await adminTenantPlanReceiptReissueAction({purchaseId})
            if (isResponseError(res)) {
                toast.error(res.message)
                return
            }
            toast.success(`ออกใบเสร็จใหม่แล้ว (${res.receiptNo})`)
            router.refresh()
        } catch {
            toast.error("ออกใบเสร็จใหม่ไม่สำเร็จ")
        } finally {
            setIsReissuing(false)
        }
    }

    return (
        <>
            <div className="mb-6 space-y-2">
                <Link href="/admin/plan-purchases?status=APPROVED" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4"/>กลับไปรายการซื้อแผน
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h1 className="text-2xl font-bold text-foreground">ใบเสร็จรับเงิน {receipts[0] ? `— ${receipts[0].orderNo}` : ""}</h1>
                    {canReissue && (
                        <Button size="sm" onClick={reissue} disabled={isReissuing}>
                            <FilePlus2 className="mr-1 h-4 w-4"/>ออกใบเสร็จใหม่
                        </Button>
                    )}
                </div>
            </div>

            {loadError && (
                <Card className="mb-4 border-destructive">
                    <CardContent className="py-4 text-sm text-destructive">{loadError}</CardContent>
                </Card>
            )}

            {receipts.length === 0 && !loadError ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">
                        ใบสั่งซื้อนี้ไม่มีใบเสร็จ (อนุมัติก่อนเริ่มออกใบเสร็จ)
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    <div className="space-y-2">
                        {receipts.map((receipt) => (
                            <Card key={receipt.id} data-testid={`receipt-row-${receipt.receiptNo}`}>
                                <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                                    <div>
                                        <p className="font-medium text-foreground">
                                            {receipt.receiptNo}{" "}
                                            {receipt.voidedAt
                                                ? <Badge variant="destructive">ยกเลิกแล้ว</Badge>
                                                : <Badge>ใช้งาน</Badge>}
                                        </p>
                                        <p className="text-xs text-muted-foreground">ออกเมื่อ {formatThaiDate(receipt.issuedAt)}</p>
                                        {receipt.voidedAt && (
                                            <p className="text-xs text-muted-foreground">
                                                ยกเลิกเมื่อ {formatThaiDate(receipt.voidedAt)} — เหตุผล: {receipt.voidReason}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex gap-2">
                                        <Button variant="outline" size="sm" onClick={() => setSelectedId(receipt.id)}>ดูใบเสร็จ</Button>
                                        {!receipt.voidedAt && (
                                            <Button variant="outline" size="sm" onClick={() => setVoiding(receipt)}
                                                    className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
                                                <XCircle className="mr-1 h-4 w-4"/>ยกเลิกใบเสร็จ
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                    {selected && (
                        <div className="overflow-x-auto rounded-lg border border-border bg-white">
                            <PlanReceiptSheet
                                receipt={selected}
                                replacedReceiptNo={selected.replacesReceiptId ? receiptNoById.get(selected.replacesReceiptId) ?? null : null}
                            />
                        </div>
                    )}
                </div>
            )}

            {voiding && (
                <VoidDialog receipt={voiding} onClose={() => setVoiding(null)} onSuccess={() => router.refresh()}/>
            )}
        </>
    )
}

function VoidDialog({receipt, onClose, onSuccess}: { receipt: PlanReceipt; onClose: () => void; onSuccess: () => void }) {
    const form = useForm<VoidFormValues>({resolver: zodResolver(voidSchema), defaultValues: {reason: ""}, mode: "onBlur"})
    const {isLoading, onSubmit} = useFormAction<VoidFormValues>(
        (data) => adminTenantPlanReceiptVoidAction({receiptId: receipt.id, reason: data.reason}),
        () => {
            onSuccess()
            onClose()
        },
        "ยกเลิกใบเสร็จแล้ว",
    )

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>ยกเลิกใบเสร็จ {receipt.receiptNo}</DialogTitle>
                    <DialogDescription>
                        ใบเสร็จจะถูกเก็บไว้พร้อมตรา &quot;ยกเลิก&quot; และเหตุผล (ลบไม่ได้) — แผนและวันหมดอายุของลูกค้าไม่เปลี่ยน ออกใบใหม่แทนได้หลังยกเลิก
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-1">
                        <label htmlFor="void-reason" className="text-sm font-medium text-foreground">เหตุผลที่ยกเลิก</label>
                        <Textarea id="void-reason" rows={3} maxLength={PLAN_PURCHASE_TEXT_MAX} placeholder="เช่น ชื่อหอไม่ถูกต้อง" {...form.register("reason")}/>
                        {form.formState.errors.reason && <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ปิด</Button>
                        <Button type="submit" variant="destructive" disabled={isLoading}>ยืนยันยกเลิกใบเสร็จ</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
