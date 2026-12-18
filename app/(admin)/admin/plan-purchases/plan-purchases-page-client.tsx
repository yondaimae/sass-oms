"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {z} from "zod"
import Link from "next/link"
import {AlertTriangle, CheckCircle2, FileImage, ReceiptText, XCircle} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Badge} from "@/components/ui/badge"
import {Card, CardContent} from "@/components/ui/card"
import {Tabs, TabsList, TabsTrigger} from "@/components/ui/tabs"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"
import {Textarea} from "@/components/ui/textarea"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {useFormAction} from "@/hooks/useFormAction"
import {adminTenantPlanPurchaseApproveAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseApprove.action"
import {adminTenantPlanPurchaseRejectAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseReject.action"
import type {PlanPurchaseReviewItem} from "@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.orchestrator"
import type {PlanPurchaseStatusValue} from "@/server/tenant/domain/repositories/tenant.repository"
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service"
import {PLAN_PURCHASE_TEXT_MAX} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto"

const STATUS_TABS: { value: PlanPurchaseStatusValue; label: string }[] = [
    {value: "PENDING", label: "รอตรวจสอบ"},
    // APP-18 — ใบที่ออกแล้วแต่ยังไม่แนบสลิป (หรือสลิปถูกตีกลับ) ดูได้อย่างเดียว ตรวจไม่ได้จนกว่าลูกค้าจะแนบ
    {value: "AWAITING_PAYMENT", label: "รอชำระ"},
    {value: "APPROVED", label: "อนุมัติแล้ว"},
    {value: "REJECTED", label: "ไม่อนุมัติ"},
    // owner ยกเลิกเองก่อนตรวจ — ดู docs/feature/tenant/plan-purchase-history-cancel.md
    {value: "CANCELED", label: "ยกเลิกแล้ว"},
]

// สีเตือน (amber) = ยังค้างอยู่: รอตรวจสอบ (แอดมินต้องทำ — ทึบ) / รอชำระ (รอลูกค้า — เส้นขอบ)
const WARNING_SOLID = "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
const WARNING_OUTLINE = "border-amber-400 text-amber-700 dark:border-amber-500/60 dark:text-amber-300"
const UPGRADE_TONE = "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300"

const STATUS_BADGE: Record<PlanPurchaseStatusValue, {
    label: string; variant: "default" | "secondary" | "destructive" | "outline"; tone?: "warning"; className?: string
}> = {
    AWAITING_PAYMENT: {label: "รอชำระ", variant: "outline", tone: "warning", className: WARNING_OUTLINE},
    PENDING: {label: "รอตรวจสอบ", variant: "outline", tone: "warning", className: WARNING_SOLID},
    APPROVED: {label: "อนุมัติแล้ว", variant: "default"},
    REJECTED: {label: "ไม่อนุมัติ", variant: "destructive"},
    CANCELED: {label: "ยกเลิกแล้ว", variant: "outline"},
}

const formatDateTime = (date: Date | string) =>
    new Date(date).toLocaleString("th-TH", {day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"})

const formatAmount = (amount: number) => `${amount.toLocaleString("th-TH")} บาท`

const KIND_LABEL: Record<PlanPurchaseReviewItem["kind"], string> = {
    NEW: "ซื้อใหม่",
    RENEWAL: "ต่ออายุ",
    UPGRADE: "อัปเกรด",
}

// บริบทของแผนเดิม → แผนใหม่ + ส่วนลด — มีความหมายเฉพาะตอนอัปเกรด (ซื้อใหม่/ต่ออายุไม่มีแผนเดิมที่ต่างจากแผนที่ซื้อ)
function PlanChangeContext({item}: { item: PlanPurchaseReviewItem }) {
    if (item.kind !== "UPGRADE") return null
    return (
        <>
            {item.fromPlanName && (
                <p className="text-xs text-muted-foreground">
                    {item.fromPlanName}{item.fromPeriodEnd && ` (สิ้นสุด ${formatDateTime(item.fromPeriodEnd)})`} → {item.planName}
                </p>
            )}
            {item.creditAmount > 0 && (
                <p className="text-xs text-muted-foreground">ส่วนลดจากแผนเดิม {formatAmount(item.creditAmount)}</p>
            )}
        </>
    )
}

// A5 — สลิปไฟล์เดียวกัน (SHA-256 ตรงกัน) ถูกแนบกับใบอื่นแล้ว ไม่ว่า tenant ไหน — เตือนแต่ไม่บล็อก แอดมินตัดสินเอง
// ดู docs/fix/security/slip-upload-abuse.md
function DuplicateSlipWarning({item}: { item: PlanPurchaseReviewItem }) {
    if (item.duplicateSlipOrderNos.length === 0) return null
    return (
        <p className={`mt-1 flex items-start gap-1 rounded-md border px-2 py-1 text-xs ${WARNING_SOLID}`} data-testid="duplicate-slip">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>
            สลิปนี้เคยแนบกับ {item.duplicateSlipOrderNos.join(", ")} — ตรวจยอดเงินเข้าก่อนอนุมัติ
        </p>
    )
}

// ใบรอชำระที่เลยกำหนดแล้วแสดงเป็นหมดอายุ (สถานะใน DB ยังเป็น AWAITING_PAYMENT — ไม่มี job เปลี่ยนสถานะ)
function StatusBadge({item}: { item: PlanPurchaseReviewItem }) {
    if (isOrderExpired({status: item.status, expiresAt: item.expiresAt ? new Date(item.expiresAt) : null}, new Date())) {
        return <Badge variant="outline">หมดอายุ</Badge>
    }
    const badge = STATUS_BADGE[item.status]
    return <Badge variant={badge.variant} className={badge.className} data-tone={badge.tone}>{badge.label}</Badge>
}

// อัปเกรดมีสีของตัวเอง (มีส่วนลดจากแผนเดิม — แอดมินต้องดูยอดละเอียดกว่า) ซื้อใหม่/ต่ออายุคงแบบเรียบ
function KindBadge({kind}: { kind: PlanPurchaseReviewItem["kind"] }) {
    const isUpgrade = kind === "UPGRADE"
    return (
        <Badge variant="outline" className={isUpgrade ? UPGRADE_TONE : undefined} data-tone={isUpgrade ? "upgrade" : undefined}>
            {KIND_LABEL[kind]}
        </Badge>
    )
}

// เหตุผลที่ไม่อนุมัติ — ใบที่สลิปถูกตีกลับกลับไปรอชำระ (APP-18) ยังเก็บเหตุผลล่าสุดไว้ให้แอดมินเห็น
const showRejectReason = (item: PlanPurchaseReviewItem) =>
    (item.status === "REJECTED" || item.status === "AWAITING_PAYMENT") && !!item.rejectReason

const submittedAtText = (item: PlanPurchaseReviewItem) =>
    item.slipSubmittedAt ? `ส่งเมื่อ ${formatDateTime(item.slipSubmittedAt)}` : `ออกเมื่อ ${formatDateTime(item.createdAt)}`

// ระบุตัวลูกค้าด้วยคนที่ส่งสลิป — ชื่อ tenant เป็น placeholder 'Default' ที่ signup ตั้งให้เสมอ (ไม่มีใครแก้) จึงไม่แสดง
const submitterName = (item: PlanPurchaseReviewItem) => item.submitter?.name ?? "ไม่ทราบผู้ส่ง"

const rejectSchema = z.object({reason: z.string().trim().min(1, "กรุณาระบุเหตุผล")})
type RejectFormValues = z.infer<typeof rejectSchema>

interface PlanPurchasesPageClientProps {
    initialData: { items: PlanPurchaseReviewItem[]; total: number }
    status: PlanPurchaseStatusValue
    page: number
    pageSize: number
    loadError?: string
}

export function PlanPurchasesPageClient({initialData, status, page, pageSize, loadError}: PlanPurchasesPageClientProps) {
    const router = useRouter()
    const [slipItem, setSlipItem] = useState<PlanPurchaseReviewItem | null>(null)
    const [approving, setApproving] = useState<PlanPurchaseReviewItem | null>(null)
    const [rejecting, setRejecting] = useState<PlanPurchaseReviewItem | null>(null)

    const {items, total} = initialData
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    const goTo = (nextStatus: PlanPurchaseStatusValue, nextPage = 1) =>
        router.push(`/admin/plan-purchases?status=${nextStatus}${nextPage > 1 ? `&page=${nextPage}` : ""}`)

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">ตรวจสอบการซื้อแผน</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    ตรวจสลิปและยืนยันว่าเงินเข้าบัญชีแล้ว แผนของลูกค้าจะเริ่มใช้งานหลังอนุมัติเท่านั้น
                </p>
            </div>

            <Tabs value={status} onValueChange={(value) => goTo(value as PlanPurchaseStatusValue)} className="mb-4">
                <TabsList>
                    {STATUS_TABS.map((tab) => (
                        <TabsTrigger key={tab.value} value={tab.value}>{tab.label}</TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>

            {loadError && (
                <Card className="mb-4 border-destructive">
                    <CardContent className="py-4 text-sm text-destructive">{loadError}</CardContent>
                </Card>
            )}

            {items.length === 0 && !loadError ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">ไม่มีรายการ</CardContent>
                </Card>
            ) : (
                <>
                    {/* mobile: card view */}
                    <div className="space-y-3 sm:hidden">
                        {items.map((item) => (
                            <Card key={item.id} data-testid={`purchase-card-${item.id}`}>
                                <CardContent className="space-y-2 py-4 text-sm">
                                    <PurchaseSummary item={item}/>
                                    <PurchaseActions item={item} onSlip={setSlipItem} onApprove={setApproving} onReject={setRejecting}/>
                                </CardContent>
                            </Card>
                        ))}
                    </div>

                    {/* desktop: table view */}
                    <div className="hidden overflow-hidden rounded-lg border border-border sm:block">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>ใบสั่งซื้อ / วันที่</TableHead>
                                    <TableHead>ผู้ส่ง / Workspace</TableHead>
                                    <TableHead>แผน</TableHead>
                                    <TableHead>ยอด</TableHead>
                                    <TableHead>สถานะ</TableHead>
                                    <TableHead className="text-right">ดำเนินการ</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {items.map((item) => (
                                    <TableRow key={item.id} data-testid={`purchase-${item.id}`}>
                                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                            <p className="font-medium text-foreground">{item.orderNo}</p>
                                            {submittedAtText(item)}
                                        </TableCell>
                                        <TableCell>
                                            <p className="font-medium text-foreground">{submitterName(item)}</p>
                                            {item.submitter && <p className="text-xs text-muted-foreground">{item.submitter.email}</p>}
                                            <p className="text-xs text-muted-foreground">Workspace: {item.workSpaceNames.join(", ") || "-"}</p>
                                            {item.note && <p className="mt-1 text-xs text-muted-foreground">หมายเหตุ: {item.note}</p>}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-2">
                                                {item.planName}
                                                <KindBadge kind={item.kind}/>
                                            </div>
                                            <PlanChangeContext item={item}/>
                                            <p className="text-xs text-muted-foreground">{item.billingPeriodDays} วัน</p>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">{formatAmount(item.amount)}</TableCell>
                                        <TableCell>
                                            <StatusBadge item={item}/>
                                            <DuplicateSlipWarning item={item}/>
                                            {showRejectReason(item) && (
                                                <p className="mt-1 max-w-48 text-xs text-muted-foreground">เหตุผล: {item.rejectReason}</p>
                                            )}
                                            {item.reviewedAt && (
                                                <p className="mt-1 text-xs text-muted-foreground">ตรวจเมื่อ {formatDateTime(item.reviewedAt)}</p>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <PurchaseActions item={item} onSlip={setSlipItem} onApprove={setApproving} onReject={setRejecting}/>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    {totalPages > 1 && (
                        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
                            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => goTo(status, page - 1)}>ก่อนหน้า</Button>
                            <span className="text-muted-foreground">หน้า {page} / {totalPages}</span>
                            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => goTo(status, page + 1)}>ถัดไป</Button>
                        </div>
                    )}
                </>
            )}

            {slipItem && <SlipDialog item={slipItem} onClose={() => setSlipItem(null)}/>}
            {approving && (
                <ApproveDialog item={approving} onClose={() => setApproving(null)} onSuccess={() => router.refresh()}/>
            )}
            {rejecting && (
                <RejectDialog item={rejecting} onClose={() => setRejecting(null)} onSuccess={() => router.refresh()}/>
            )}
        </>
    )
}

function PurchaseSummary({item}: { item: PlanPurchaseReviewItem }) {
    return (
        <>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="font-medium text-foreground">{submitterName(item)}</p>
                    {item.submitter && <p className="text-xs text-muted-foreground">{item.submitter.email}</p>}
                    <p className="text-xs text-muted-foreground">Workspace: {item.workSpaceNames.join(", ") || "-"}</p>
                </div>
                <StatusBadge item={item}/>
            </div>
            <p>{item.planName} · {formatAmount(item.amount)} · {item.billingPeriodDays} วัน <KindBadge kind={item.kind}/></p>
            <PlanChangeContext item={item}/>
            <DuplicateSlipWarning item={item}/>
            <p className="text-xs text-muted-foreground">{item.orderNo} · {submittedAtText(item)}</p>
            {item.note && <p className="text-xs text-muted-foreground">หมายเหตุ: {item.note}</p>}
            {showRejectReason(item) && (
                <p className="text-xs text-muted-foreground">เหตุผล: {item.rejectReason}</p>
            )}
        </>
    )
}

interface PurchaseActionsProps {
    item: PlanPurchaseReviewItem
    onSlip: (item: PlanPurchaseReviewItem) => void
    onApprove: (item: PlanPurchaseReviewItem) => void
    onReject: (item: PlanPurchaseReviewItem) => void
}

function PurchaseActions({item, onSlip, onApprove, onReject}: PurchaseActionsProps) {
    return (
        <div className="flex flex-wrap items-center justify-end gap-2">
            {item.slipSignedUrl ? (
                <Button variant="outline" size="sm" onClick={() => onSlip(item)}>
                    <FileImage className="mr-1 h-4 w-4"/>ดูสลิป
                </Button>
            ) : (
                <span className="text-xs text-muted-foreground">{item.slipPath ? "ไม่พบไฟล์สลิป" : "ยังไม่แนบสลิป"}</span>
            )}
            {/* ใบเสร็จรับเงิน — ดู/ยกเลิก/ออกใหม่ docs/feature/tenant/plan-purchase-receipt.md (D4) */}
            {item.status === "APPROVED" && (
                <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/plan-purchases/${item.id}/receipts`}><ReceiptText className="mr-1 h-4 w-4"/>ใบเสร็จ</Link>
                </Button>
            )}
            {item.status === "PENDING" && (
                <>
                    <Button size="sm" onClick={() => onApprove(item)}>
                        <CheckCircle2 className="mr-1 h-4 w-4"/>อนุมัติ
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => onReject(item)}>
                        <XCircle className="mr-1 h-4 w-4"/>ไม่อนุมัติ
                    </Button>
                </>
            )}
        </div>
    )
}

function SlipDialog({item, onClose}: { item: PlanPurchaseReviewItem; onClose: () => void }) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>สลิป — {submitterName(item)}</DialogTitle>
                    <DialogDescription>{item.planName} · {formatAmount(item.amount)}</DialogDescription>
                </DialogHeader>
                {item.slipSignedUrl && (
                    <img src={item.slipSignedUrl} alt="slip" className="max-h-[70vh] w-full object-contain"/>
                )}
            </DialogContent>
        </Dialog>
    )
}

interface DecisionDialogProps {
    item: PlanPurchaseReviewItem
    onClose: () => void
    onSuccess: () => void
}

function ApproveDialog({item, onClose, onSuccess}: DecisionDialogProps) {
    const {isLoading, onSubmit} = useFormAction<{ purchaseId: string }>(
        (data) => adminTenantPlanPurchaseApproveAction(data),
        () => {
            onSuccess()
            onClose()
        },
        "อนุมัติรายการแล้ว",
    )

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>อนุมัติการซื้อแผน</DialogTitle>
                    <DialogDescription>
                        ยืนยันว่าตรวจสอบเงินเข้าบัญชีแล้ว — แผน {item.planName} ของ {submitterName(item)} จะเริ่มใช้งานทันที
                        ({formatAmount(item.amount)} / {item.billingPeriodDays} วัน)
                    </DialogDescription>
                </DialogHeader>
                <DuplicateSlipWarning item={item}/>
                <DialogFooter>
                    <Button variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                    <Button disabled={isLoading} onClick={() => onSubmit({purchaseId: item.id})}>ยืนยันอนุมัติ</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function RejectDialog({item, onClose, onSuccess}: DecisionDialogProps) {
    const form = useForm<RejectFormValues>({
        resolver: zodResolver(rejectSchema),
        defaultValues: {reason: ""},
        mode: "onBlur",
    })
    const {isLoading, onSubmit} = useFormAction<RejectFormValues>(
        (data) => adminTenantPlanPurchaseRejectAction({purchaseId: item.id, reason: data.reason}),
        () => {
            onSuccess()
            onClose()
        },
        "บันทึกการไม่อนุมัติแล้ว",
    )

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>ไม่อนุมัติการซื้อแผน</DialogTitle>
                    <DialogDescription>
                        {submitterName(item)} — {item.planName} · {formatAmount(item.amount)} เหตุผลจะถูกส่งให้ผู้ส่งสลิปทางอีเมล
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-1">
                        <label htmlFor="reject-reason" className="text-sm font-medium text-foreground">เหตุผลที่ไม่อนุมัติ</label>
                        <Textarea id="reject-reason" rows={3} maxLength={PLAN_PURCHASE_TEXT_MAX} placeholder="เช่น ยอดโอนไม่ตรงกับราคาแผน" {...form.register("reason")}/>
                        {form.formState.errors.reason && (
                            <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                        <Button type="submit" variant="destructive" disabled={isLoading}>ยืนยันไม่อนุมัติ</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
