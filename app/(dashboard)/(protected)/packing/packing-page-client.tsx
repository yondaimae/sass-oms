"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {Package} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useCatalogRun} from "@/components/catalog/use-catalog-run"
import {IResponsePackingList} from "@/server/order/applications/packing-list-read/packingListRead.orchestrator"
import {IResponseOrder} from "@/server/order/applications/dto/order.dto"
import {orderDoneAction} from "@/server/order/infrastructure/actions/orderDone.action"
import {PackingCard} from "@/components/packing/packing-card"
import {OrderConfirmDialog} from "@/components/order/order-confirm-dialog"

const text = MessageKeyMap.content

// B6 — แท็บ "แพ็ก": ออเดอร์ค้างทีละใบ เรียงวันส่งใกล้สุดก่อน · "เสร็จแล้ว" → dialog ยืนยัน (ชื่อลูกค้า · หายจาก 3 หน้า · ย้อนเป็นค้างได้ที่ /) → router.refresh()
export function PackingPageClient({list, canChange}: { list: IResponsePackingList | null; canChange: boolean }) {
    useRequirePermission("view_packing")
    const router = useRouter()
    const refresh = () => router.refresh()
    const {busy, run} = useCatalogRun(refresh)
    const [pending, setPending] = useState<IResponseOrder | null>(null)
    const [shown, setShown] = useState<IResponseOrder | null>(null)

    if (!list) {
        return (
            <Card>
                <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                    <p className="text-sm text-destructive">{t(text.packingLoadError)}</p>
                    <Button variant="outline" onClick={refresh}>{t(text.packingRetry)}</Button>
                </CardContent>
            </Card>
        )
    }

    const ask = (order: IResponseOrder) => {
        setShown(order)
        setPending(order)
    }
    const confirm = () => {
        const target = pending
        if (!target) return
        void run(() => orderDoneAction({id: target.id}), t(text.packingDoneToast)).then(() => setPending(null))
    }

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.packingTitle)}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t(text.packingDescription)}</p>
            </div>

            {list.orders.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <Package className="h-10 w-10 text-muted-foreground"/>
                        <p className="text-sm text-muted-foreground">{t(text.packingEmpty)}</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                    {list.orders.map((order) => (
                        <PackingCard key={order.id} order={order} today={list.today} busy={busy} canChange={canChange} onDone={() => ask(order)}/>
                    ))}
                </div>
            )}

            <OrderConfirmDialog
                open={pending !== null}
                onOpenChange={(open) => !open && setPending(null)}
                title={t(text.packingDoneTitle)}
                description={t(text.packingDoneMessage, {name: shown?.customerName ?? ""})}
                confirmLabel={t(text.packingDoneConfirm)}
                busy={busy}
                onConfirm={confirm}
            />
        </>
    )
}
