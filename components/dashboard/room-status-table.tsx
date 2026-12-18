import Link from "next/link"
import {DoorOpen} from "lucide-react"
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card"
import {Button} from "@/components/ui/button"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto"
import {RoomStatus} from "@/server/rooms/domain/entities/room.entity"
import {
    IResponseBillingCyclePeriod,
    IResponseInvoiceDetail,
} from "@/server/billing/applications/dto/billingCycle.dto"
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types"

const PREVIEW_LIMIT = 50

const roomStatusMeta: Record<RoomStatus, { label: string; badge: string; dot: string }> = {
    OCCUPIED: {label: "มีผู้เช่า", badge: "bg-[var(--primary-light)] text-primary", dot: "bg-primary"},
    VACANT: {
        label: "ว่าง",
        badge: "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]",
        dot: "bg-[var(--accent-yellow)]",
    },
}

function RoomStatusBadge({status}: { status: RoomStatus }) {
    const meta = roomStatusMeta[status]
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.badge}`}>
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${meta.dot}`}/>
            {meta.label}
        </span>
    )
}

// สถานะบิลของห้องในรอบเดือนปัจจุบัน — แยก VACANT ออกจาก NOT_INVOICED เพราะ cyclePeriod.invoice[] มีแค่ห้อง
// OCCUPIED เท่านั้น (ดู server/billing/applications/billing-cycle/billingCycle.orchestrator.ts ที่เรียก
// roomRepository.findOccupiedByIds ซึ่งกรอง status OCCUPIED เสมอ) ห้องว่างจึงไม่มี entry ใน invoiceByRoomId เลย
// — ถ้าไม่แยกเคสจะโชว์ "ยังไม่ออกบิล" กับห้องว่างซึ่งเข้าใจผิดว่าต้องออกบิลทั้งที่ไม่มีผู้เช่า
type BillBadgeStatus = "VACANT" | "NOT_INVOICED" | "DRAFT" | "PUBLISHED" | "PAID"

const billStatusMeta: Record<BillBadgeStatus, { label: string; badge: string; dot: string }> = {
    VACANT: {label: "ห้องว่าง", badge: "bg-muted text-muted-foreground", dot: "bg-muted-foreground"},
    NOT_INVOICED: {label: "ยังไม่ออกบิล", badge: "bg-muted text-muted-foreground", dot: "bg-muted-foreground"},
    DRAFT: {
        label: "ร่างบิล",
        badge: "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]",
        dot: "bg-[var(--accent-yellow)]",
    },
    PUBLISHED: {
        label: "รอชำระ",
        badge: "bg-[var(--accent-pink-light)] text-[var(--accent-pink)]",
        dot: "bg-[var(--accent-pink)]",
    },
    PAID: {label: "ชำระแล้ว", badge: "bg-[var(--primary-light)] text-primary", dot: "bg-primary"},
}

function resolveBillStatus(room: RoomCommand, invoice?: IResponseInvoiceDetail): BillBadgeStatus {
    if (room.status === "VACANT") return "VACANT"
    if (!invoice?.id) return "NOT_INVOICED"
    return invoice.status ?? "NOT_INVOICED"
}

function BillStatusBadge({room, invoice}: { room: RoomCommand; invoice?: IResponseInvoiceDetail }) {
    const meta = billStatusMeta[resolveBillStatus(room, invoice)]
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.badge}`}>
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${meta.dot}`}/>
            {meta.label}
        </span>
    )
}

// Mobile card view
function RoomPreviewCard({room, invoice}: { room: RoomCommand; invoice?: IResponseInvoiceDetail }) {
    return (
        <div className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
            <div className="flex items-center gap-3">
                <div
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary-light)]">
                    <DoorOpen className="h-5 w-5 text-primary"/>
                </div>
                <div>
                    <p className="font-medium text-foreground">ห้อง {room.name}</p>
                    <p className="text-sm text-muted-foreground">{formatCurrency(room.baseRent)} บาท/เดือน</p>
                </div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
                <RoomStatusBadge status={room.status}/>
                <BillStatusBadge room={room} invoice={invoice}/>
            </div>
        </div>
    )
}

interface RoomStatusTableProps {
    rooms: RoomCommand[]
    cyclePeriod: IResponseBillingCyclePeriod | null
}

export function RoomStatusTable({rooms, cyclePeriod}: RoomStatusTableProps) {
    const invoiceByRoomId = new Map((cyclePeriod?.invoice ?? []).map((inv) => [inv.roomId, inv]))
    const previewRooms = rooms.slice(0, PREVIEW_LIMIT)

    return (
        <Card>
            <CardHeader className="flex flex-col gap-4 space-y-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <CardTitle className="text-lg font-semibold">สถานะห้องพัก</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                        ภาพรวมห้องพักและสถานะบิลเดือนนี้
                    </p>
                </div>
                <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full border-primary text-primary hover:bg-[var(--primary-light)] hover:text-primary sm:w-auto"
                >
                    <Link href="/rooms">ดูห้องทั้งหมด</Link>
                </Button>
            </CardHeader>
            <CardContent className="p-0">
                {/* Mobile card view */}
                <div className="flex flex-col gap-3 p-4 sm:hidden">
                    {previewRooms.length === 0 ? (
                        <div className="py-8 text-center text-muted-foreground">ไม่พบห้องพัก</div>
                    ) : (
                        previewRooms.map((room) => (
                            <RoomPreviewCard
                                key={room.id}
                                room={room}
                                invoice={invoiceByRoomId.get(room.id as string)}
                            />
                        ))
                    )}
                </div>

                {/* Desktop table view */}
                <div className="hidden overflow-x-auto sm:block">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-muted/50 hover:bg-muted/50">
                                <TableHead className="font-semibold">ห้อง</TableHead>
                                <TableHead className="font-semibold">ราคา/เดือน</TableHead>
                                <TableHead className="font-semibold">สถานะห้อง</TableHead>
                                <TableHead className="font-semibold">สถานะบิลเดือนนี้</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {previewRooms.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={4} className="h-24 text-center">
                                        <p className="text-muted-foreground">ไม่พบห้องพัก</p>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                previewRooms.map((room) => (
                                    <TableRow key={room.id}>
                                        <TableCell className="font-medium text-foreground">
                                            <div className="flex items-center gap-2">
                                                <div
                                                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-light)]">
                                                    <DoorOpen className="h-4 w-4 text-primary"/>
                                                </div>
                                                ห้อง {room.name}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {formatCurrency(room.baseRent)} บาท
                                        </TableCell>
                                        <TableCell>
                                            <RoomStatusBadge status={room.status}/>
                                        </TableCell>
                                        <TableCell>
                                            <BillStatusBadge
                                                room={room}
                                                invoice={invoiceByRoomId.get(room.id as string)}
                                            />
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>
    )
}
