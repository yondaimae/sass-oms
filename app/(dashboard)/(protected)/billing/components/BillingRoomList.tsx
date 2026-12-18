'use client'

import {Eye, Droplets, Layers, Zap} from "lucide-react";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Checkbox} from "@/components/ui/checkbox";
import {RoomBillingData, formatCurrency, formatReading, monthOptions} from "./billing.types";
import {InvoiceStatusBadge} from "./InvoiceStatusBadge";
import {RoomActionsMenu} from "./RoomActionsMenu";
import {RoomStateBadge} from "./RoomStateBadge";

interface BillingRoomListProps {
    filteredRooms: RoomBillingData[];
    selectedRoomIds: Set<string>;
    eligibleIds: Set<string>;
    allEligibleSelected: boolean;
    cycleMonth: number;
    cycleYear: number;
    onSelectAll: (checked: boolean) => void;
    onToggleRoom: (roomId: string, checked: boolean) => void;
    onOpenPreview: (roomId: string, roomNumber: string) => void;
    onOpenConfirmPayment: (room: RoomBillingData) => void;
    onOpenMarkPaidWithoutSlip: (room: RoomBillingData) => void;
    onOpenReplaceSlip: (room: RoomBillingData) => void;
    onOpenEditInvoice: (room: RoomBillingData) => void;
    onOpenPrint: (roomId: string, roomNumber: string) => void;
    onPublishInvoice: (room: RoomBillingData) => void;
    // ห้องที่บิลร่างใช้ข้อมูลเก่า — docs/fix/billing/rate-change-flow.md Rule E
    staleRoomIds?: ReadonlySet<string>;
    onDeleteDraftInvoice: (room: RoomBillingData) => void;
    canDeleteDraft: boolean;
}

export function BillingRoomList({
    filteredRooms,
    selectedRoomIds,
    eligibleIds,
    allEligibleSelected,
    cycleMonth,
    cycleYear,
    onSelectAll,
    onToggleRoom,
    onOpenPreview,
    onOpenConfirmPayment,
    onOpenMarkPaidWithoutSlip,
    onOpenReplaceSlip,
    onOpenEditInvoice,
    onOpenPrint,
    onPublishInvoice,
    staleRoomIds = new Set<string>(),
    onDeleteDraftInvoice,
    canDeleteDraft,
}: BillingRoomListProps) {
    const emptyState = (
        <p className="text-muted-foreground">ไม่พบข้อมูลห้องตามตัวกรอง</p>
    );

    return (
        <>
            {/* Mobile Cards */}
            <div className="mb-6 grid gap-4 sm:hidden">
                {filteredRooms.length === 0 ? (
                    <Card>
                        <CardContent className="p-8 text-center text-sm text-muted-foreground">
                            ไม่พบข้อมูลห้องตามตัวกรอง
                        </CardContent>
                    </Card>
                ) : filteredRooms.map((room) => (
                    <Card
                        key={room.id}
                        className={`overflow-hidden ${room.waterUsage !== null && room.electricUsage !== null ? "border-primary/30 bg-primary/5" : ""}`}
                    >
                        <CardContent className="p-4">
                            <div className="mb-3 flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    {room.invoiceStatus === null && (
                                        <Checkbox
                                            checked={selectedRoomIds.has(room.id)}
                                            onCheckedChange={(c) => onToggleRoom(room.id, !!c)}
                                        />
                                    )}
                                    <div>
                                        <span className="text-lg font-bold text-foreground">ห้อง {room.roomNumber}</span>
                                        <div><RoomStateBadge roomState={room.roomState}/></div>
                                        <p className="text-sm text-muted-foreground">ค่าเช่า {formatCurrency(room.baseRent)} บาท</p>
                                        {room.invoiceTotalAmount !== null && (
                                            <p className="text-sm font-semibold text-primary">
                                                ยอดบิล {formatCurrency(room.invoiceTotalAmount)} บาท
                                            </p>
                                        )}
                                    </div>
                                </div>
                                {room.invoiceStatus !== null && <InvoiceStatusBadge status={room.invoiceStatus}/>}
                            </div>
                            <div className="mb-3 flex items-center gap-4 text-sm">
                                <div className="flex items-center gap-1.5">
                                    <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                                    {room.waterUsage !== null
                                        ? <span className="font-mono text-foreground">{formatReading(room.waterUsage)} หน่วย</span>
                                        : <span className="text-muted-foreground">น้ำ ยังไม่บันทึก</span>}
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                                    {room.electricUsage !== null
                                        ? <span className="font-mono text-foreground">{formatReading(room.electricUsage)} หน่วย</span>
                                        : <span className="text-muted-foreground">ไฟ ยังไม่บันทึก</span>}
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" className="flex-1 gap-1.5"
                                        onClick={() => onOpenPreview(room.id, room.roomNumber)}>
                                    <Eye className="h-3.5 w-3.5"/>ดูบิล
                                </Button>
                                <RoomActionsMenu
                                    invoiceStatus={room.invoiceStatus}
                                    onConfirmPayment={() => onOpenConfirmPayment(room)}
                                    onMarkPaidWithoutSlip={() => onOpenMarkPaidWithoutSlip(room)}
                                    onReplaceSlip={() => onOpenReplaceSlip(room)}
                                    onShare={() => onOpenPreview(room.id, room.roomNumber)}
                                    onEditInvoice={() => onOpenEditInvoice(room)}
                                    onPrint={() => onOpenPrint(room.id, room.roomNumber)}
                                    onPublishInvoice={() => onPublishInvoice(room)}
                                    isStale={staleRoomIds.has(room.id)}
                                    onDeleteDraftInvoice={() => onDeleteDraftInvoice(room)}
                                    canDeleteDraft={canDeleteDraft}
                                />
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {/* Desktop Table */}
            <Card className="hidden sm:block">
                <CardHeader className="pb-4">
                    <CardTitle>รายการห้องที่จะรวมในรอบบิล</CardTitle>
                    <CardDescription>
                        รอบ {monthOptions.find((m) => m.value === cycleMonth)?.label} {cycleYear}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="w-12">
                                        <Checkbox
                                            checked={allEligibleSelected}
                                            onCheckedChange={(c) => onSelectAll(!!c)}
                                            disabled={eligibleIds.size === 0}
                                            aria-label="เลือกทั้งหมด"
                                        />
                                    </TableHead>
                                    <TableHead className="w-28">ห้อง</TableHead>
                                    <TableHead className="text-right">ค่าเช่า</TableHead>
                                    <TableHead className="text-center">
                                        <div className="flex items-center justify-center gap-1.5">
                                            <Droplets className="h-4 w-4 text-[var(--accent-teal)]"/>
                                            <span>มิเตอร์น้ำ</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-center">
                                        <div className="flex items-center justify-center gap-1.5">
                                            <Zap className="h-4 w-4 text-[var(--accent-yellow)]"/>
                                            <span>มิเตอร์ไฟ</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-center">
                                        <div className="flex items-center justify-center gap-1.5">
                                            <Layers className="h-4 w-4 text-muted-foreground"/>
                                            <span>บริการเสริม</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-right">ยอดรวม</TableHead>
                                    <TableHead className="w-32 text-center">สถานะ</TableHead>
                                    <TableHead className="w-24 text-center">ดูบิล</TableHead>
                                    <TableHead className="w-16 text-center">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRooms.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={10} className="h-24 text-center">
                                            {emptyState}
                                        </TableCell>
                                    </TableRow>
                                ) : filteredRooms.map((room) => (
                                    <TableRow key={room.id} className="group">
                                        <TableCell>
                                            <Checkbox
                                                checked={selectedRoomIds.has(room.id)}
                                                onCheckedChange={(c) => onToggleRoom(room.id, !!c)}
                                                disabled={room.invoiceStatus !== null}
                                                aria-label={`เลือกห้อง ${room.roomNumber}`}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <span className="font-semibold text-foreground">{room.roomNumber}</span>
                                            {room.roomState && <div className="mt-1"><RoomStateBadge roomState={room.roomState}/></div>}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <span className="font-mono text-sm">{formatCurrency(room.baseRent)}</span>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {room.waterUsage !== null
                                                ? <span className="font-mono text-sm text-foreground">{formatReading(room.waterUsage)} หน่วย</span>
                                                : <Badge variant="secondary" className="text-muted-foreground">ยังไม่บันทึก</Badge>}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {room.electricUsage !== null
                                                ? <span className="font-mono text-sm text-foreground">{formatReading(room.electricUsage)} หน่วย</span>
                                                : <Badge variant="secondary" className="text-muted-foreground">ยังไม่บันทึก</Badge>}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <span className="font-mono text-sm text-muted-foreground">{room.activeSubscriptionCount}</span>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {room.invoiceTotalAmount !== null
                                                ? <span className="font-mono text-sm font-semibold text-primary">{formatCurrency(room.invoiceTotalAmount)} บาท</span>
                                                : <span className="text-xs text-muted-foreground">—</span>}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            {room.invoiceStatus !== null
                                                ? <InvoiceStatusBadge status={room.invoiceStatus}/>
                                                : <span className="text-xs text-muted-foreground">—</span>}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Button variant="outline" size="sm" className="h-8 gap-1.5"
                                                    onClick={() => onOpenPreview(room.id, room.roomNumber)}>
                                                <Eye className="h-3.5 w-3.5"/>ดูบิล
                                            </Button>
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <RoomActionsMenu
                                                invoiceStatus={room.invoiceStatus}
                                                onConfirmPayment={() => onOpenConfirmPayment(room)}
                                                onMarkPaidWithoutSlip={() => onOpenMarkPaidWithoutSlip(room)}
                                                onReplaceSlip={() => onOpenReplaceSlip(room)}
                                                onShare={() => onOpenPreview(room.id, room.roomNumber)}
                                                onEditInvoice={() => onOpenEditInvoice(room)}
                                                onPrint={() => onOpenPrint(room.id, room.roomNumber)}
                                                onPublishInvoice={() => onPublishInvoice(room)}
                                                isStale={staleRoomIds.has(room.id)}
                                                onDeleteDraftInvoice={() => onDeleteDraftInvoice(room)}
                                                canDeleteDraft={canDeleteDraft}
                                            />
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </>
    );
}
