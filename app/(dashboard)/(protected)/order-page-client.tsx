"use client"

import {useState} from "react"
import Link from "next/link"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {ClipboardList} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {cn} from "@/server/share/libs/helper"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {IResponseOrder, IResponseOrderPage} from "@/server/order/applications/dto/order.dto"
import {orderCancelAction} from "@/server/order/infrastructure/actions/orderCancel.action"
import {orderReopenAction} from "@/server/order/infrastructure/actions/orderReopen.action"
import {orderDeleteAction} from "@/server/order/infrastructure/actions/orderDelete.action"
import {useCatalogRun} from "@/components/catalog/use-catalog-run"
import {OrderForm} from "@/components/order/order-form"
import {OrderCard} from "@/components/order/order-card"
import {OrderConfirmDialog} from "@/components/order/order-confirm-dialog"

const text = MessageKeyMap.content
type Pending = { kind: "cancel" | "delete" | "reopen"; order: IResponseOrder }

// B4 — แท็บ 1 กรอกออเดอร์: ฟอร์มด้านบน (ใหม่/แก้) + รายการค้างเรียงวันส่งใกล้สุดก่อน · ตัวกรอง "ยกเลิกแล้ว" (?status=CANCELLED) · "เสร็จแล้ว" (?status=DONE — B6b อ่านอย่างเดียว + ย้อนเป็นค้าง)
// หลังบันทึก/ยกเลิก/ลบ → router.refresh() (หน้า server อ่านใหม่ · ไม่มี cache) — docs/feature/bakery/B4-order-entry.md
export function OrderPageClient({status, initialData, loadFailed = false}: {
    status: "PENDING" | "CANCELLED" | "DONE"
    initialData: IResponseOrderPage
    loadFailed?: boolean
}) {
    useRequirePermission("view_order")
    const router = useRouter()
    const {hasPermission} = useDashboardProfile()
    const canAdd = hasPermission("add_order")
    const canChange = hasPermission("change_order")
    const canDelete = hasPermission("delete_order")
    const canReopen = hasPermission("change_packing")
    const refresh = () => router.refresh()
    const {busy, run} = useCatalogRun(refresh)
    const [editing, setEditing] = useState<IResponseOrder | null>(null)
    const [pending, setPending] = useState<Pending | null>(null)
    const [shown, setShown] = useState<Pending | null>(null)
    const {orders, options, today} = initialData
    const isPendingList = status === "PENDING"
    const showForm = !loadFailed && isPendingList && (editing ? canChange : canAdd)
    const noOptions = options.products.length === 0 || options.packTypes.length === 0

    const ask = (next: Pending) => {
        setShown(next)
        setPending(next)
    }
    const confirm = () => {
        const target = pending
        if (!target) return
        if (editing?.id === target.order.id) setEditing(null)
        const call = target.kind === "cancel" ? orderCancelAction : target.kind === "reopen" ? orderReopenAction : orderDeleteAction
        const message = target.kind === "cancel" ? t(text.orderEntryCancelledToast)
            : target.kind === "reopen" ? t(text.orderEntryReopenToast) : t(MessageKeyMap.success.delete)
        void run(() => call({id: target.order.id}), message).then(() => setPending(null))
    }

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.orderEntryTitle)}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t(text.orderEntryDescription)}</p>
            </div>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
                {showForm && (
                    noOptions && !editing ? (
                        <Card><CardContent className="py-6 text-sm text-muted-foreground">{t(text.orderEntryNoOptions)}</CardContent></Card>
                    ) : (
                        <OrderForm options={options} today={today} editing={editing} onDone={() => {
                            setEditing(null)
                            refresh()
                        }}/>
                    )
                )}

                <section className={cn("space-y-4", !showForm && "lg:col-span-2")}>
                    <nav className="flex gap-2">
                        <Link href="/" onClick={() => setEditing(null)} className={cn("rounded-full border px-3 py-1 text-sm", isPendingList && "bg-primary text-primary-foreground")}>
                            {t(text.orderEntryPending)}
                        </Link>
                        <Link href="/?status=CANCELLED" onClick={() => setEditing(null)} className={cn("rounded-full border px-3 py-1 text-sm", status === "CANCELLED" && "bg-primary text-primary-foreground")}>
                            {t(text.orderEntryCancelled)}
                        </Link>
                        <Link href="/?status=DONE" onClick={() => setEditing(null)} className={cn("rounded-full border px-3 py-1 text-sm", status === "DONE" && "bg-primary text-primary-foreground")}>
                            {t(text.orderEntryDoneFilter)}
                        </Link>
                    </nav>

                    {loadFailed ? (
                        <Card>
                            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                                <p className="text-sm text-destructive">{t(text.orderEntryLoadError)}</p>
                                <Button variant="outline" onClick={refresh}>{t(text.orderEntryRetry)}</Button>
                            </CardContent>
                        </Card>
                    ) : orders.length === 0 ? (
                        <Card>
                            <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                                <ClipboardList className="h-10 w-10 text-muted-foreground"/>
                                <p className="text-sm text-muted-foreground">
                                    {isPendingList ? t(text.orderEntryEmptyPending) : status === "DONE" ? t(text.orderEntryEmptyDone) : t(text.orderEntryEmptyCancelled)}
                                </p>
                            </CardContent>
                        </Card>
                    ) : (
                        <div className="space-y-3">
                            {orders.map((order) => (
                                <OrderCard
                                    key={order.id}
                                    order={order}
                                    busy={busy}
                                    canChange={canChange}
                                    canDelete={canDelete}
                                    canReopen={canReopen}
                                    onEdit={() => setEditing(order)}
                                    onCancel={() => ask({kind: "cancel", order})}
                                    onDelete={() => ask({kind: "delete", order})}
                                    onReopen={() => ask({kind: "reopen", order})}
                                />
                            ))}
                        </div>
                    )}
                </section>
            </div>

            <OrderConfirmDialog
                open={pending !== null}
                onOpenChange={(open) => !open && setPending(null)}
                title={shown?.kind === "delete" ? t(text.orderEntryDeleteTitle) : shown?.kind === "reopen" ? t(text.orderEntryReopenTitle) : t(text.orderEntryCancelTitle)}
                description={shown?.kind === "delete"
                    ? t(text.orderEntryDeleteMessage, {name: shown.order.customerName})
                    : shown?.kind === "reopen"
                        ? t(text.orderEntryReopenMessage, {name: shown.order.customerName})
                        : t(text.orderEntryCancelMessage, {name: shown?.order.customerName ?? ""})}
                confirmLabel={shown?.kind === "delete" ? t(text.orderEntryDeleteConfirm) : shown?.kind === "reopen" ? t(text.orderEntryReopenConfirm) : t(text.orderEntryCancelConfirm)}
                destructive={shown?.kind === "delete"}
                busy={busy}
                onConfirm={confirm}
            />
        </>
    )
}
