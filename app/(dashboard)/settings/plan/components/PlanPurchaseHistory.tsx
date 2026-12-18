'use client'

import {useState} from "react";
import Link from "next/link";
import {FileImage, FileText, Loader2, XCircle} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanPurchaseHistoryListAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action";
import type {PlanPurchaseHistoryItem, PlanPurchaseStatusValue} from "@/server/tenant/domain/repositories/tenant.repository";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service";

export interface PlanPurchaseHistoryPage {
    items: PlanPurchaseHistoryItem[];
    total: number;
}

type DisplayStatus = PlanPurchaseStatusValue | 'EXPIRED';

const STATUS_BADGE: Record<DisplayStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    AWAITING_PAYMENT: {label: 'รอชำระ', variant: 'secondary'},
    EXPIRED: {label: 'หมดอายุ', variant: 'outline'},
    PENDING: {label: 'รอตรวจสอบ', variant: 'secondary'},
    APPROVED: {label: 'อนุมัติแล้ว', variant: 'default'},
    REJECTED: {label: 'ไม่อนุมัติ', variant: 'destructive'},
    CANCELED: {label: 'ยกเลิกแล้ว', variant: 'outline'},
};

const KIND_LABEL: Record<PlanPurchaseHistoryItem['kind'], string> = {
    NEW: 'ซื้อใหม่',
    RENEWAL: 'ต่ออายุ',
    UPGRADE: 'อัปเกรด',
};

function formatDate(date: Date | string) {
    return new Date(date).toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: 'numeric'});
}

// APP-18 — ใบรอชำระที่เลยกำหนดแสดงเป็น "หมดอายุ" (ประเมินตอนแสดง ไม่มี cron เปลี่ยนสถานะ)
function displayStatus(item: PlanPurchaseHistoryItem): DisplayStatus {
    const expiresAt = item.expiresAt ? new Date(item.expiresAt) : null;
    return isOrderExpired({status: item.status, expiresAt}, new Date()) ? 'EXPIRED' : item.status;
}

function StatusBadge({item}: { item: PlanPurchaseHistoryItem }) {
    const badge = STATUS_BADGE[displayStatus(item)];
    return <Badge variant={badge.variant}>{badge.label}</Badge>;
}

function planLabel(item: PlanPurchaseHistoryItem) {
    return item.kind === 'UPGRADE' && item.fromPlanName ? `${item.fromPlanName} → ${item.planName}` : item.planName;
}

// ผลลัพธ์ของรายการ — เหตุผลที่ปฏิเสธสำคัญที่สุด (owner ต้องรู้ว่าต้องแก้อะไรก่อนส่งใหม่)
function outcomeText(item: PlanPurchaseHistoryItem): string | null {
    if (item.status === 'REJECTED') return `เหตุผล: ${item.rejectReason ?? '-'}`;
    if (item.status === 'AWAITING_PAYMENT' && item.rejectReason) return `สลิปไม่ผ่าน: ${item.rejectReason}`;
    if (item.status === 'CANCELED' && item.canceledAt) return `ยกเลิกเมื่อ ${formatDate(item.canceledAt)}`;
    if (item.status === 'APPROVED' && item.reviewedAt) return `อนุมัติเมื่อ ${formatDate(item.reviewedAt)}`;
    return null;
}

function Amount({item}: { item: PlanPurchaseHistoryItem }) {
    return (
        <>
            <span>{formatCurrency(item.amount)} บาท</span>
            {item.creditAmount > 0 && (
                <span className="block text-xs text-muted-foreground">ส่วนลดจากแผนเดิม {formatCurrency(item.creditAmount)} บาท</span>
            )}
        </>
    );
}

interface RowActionsProps {
    item: PlanPurchaseHistoryItem;
    // แถวที่กำลัง sign สลิปอยู่ — ปุ่มดูสลิปของแถวนั้น disabled + spinner
    slipLoadingId?: string | null;
    onCancel: (item: PlanPurchaseHistoryItem) => void;
    onViewSlip: (item: PlanPurchaseHistoryItem) => void;
}

function RowActions({item, slipLoadingId, onCancel, onViewSlip}: RowActionsProps) {
    const isSigning = slipLoadingId === item.id;
    const status = displayStatus(item);
    return (
        <div className="flex flex-wrap items-center justify-end gap-2">
            <Button asChild variant="outline" size="sm">
                <Link href={`/settings/plan/orders/${item.id}`}><FileText className="mr-1 h-4 w-4"/>ดูใบสั่งซื้อ</Link>
            </Button>
            {/* ใบที่ยังไม่เคยแนบสลิปไม่มีอะไรให้ดู (ใบที่ถูกปฏิเสธแล้วกลับเป็นรอชำระยังเปิดสลิปเดิมได้ผ่านหน้าใบ) */}
            {item.status !== 'AWAITING_PAYMENT' && (
                <Button variant="outline" size="sm" disabled={isSigning} onClick={() => onViewSlip(item)}>
                    {isSigning ? <Loader2 className="mr-1 h-4 w-4 animate-spin"/> : <FileImage className="mr-1 h-4 w-4"/>}ดูสลิป
                </Button>
            )}
            {/* BR-25: ยกเลิกได้เฉพาะใบที่ยังไม่แนบสลิป */}
            {status === 'AWAITING_PAYMENT' && (
                <Button variant="outline" size="sm" onClick={() => onCancel(item)}>
                    <XCircle className="mr-1 h-4 w-4"/>ยกเลิก
                </Button>
            )}
        </div>
    );
}

interface PlanPurchaseHistoryProps extends Omit<RowActionsProps, 'item'> {
    // หน้าแรกจาก Server Component — parent ใส่ key ตามข้อมูลนี้ ให้ component reset หลัง router.refresh()
    // (ไม่งั้นหน้าที่โหลดเพิ่มไว้ใน state จะค้างสถานะเก่า เช่นแถวที่เพิ่งยกเลิกยังเป็น "รอตรวจสอบ")
    initialHistory: PlanPurchaseHistoryPage;
}

export function PlanPurchaseHistory({initialHistory, slipLoadingId, onCancel, onViewSlip}: PlanPurchaseHistoryProps) {
    const [items, setItems] = useState(initialHistory.items);
    const [total, setTotal] = useState(initialHistory.total);
    const [isLoadingMore, setIsLoadingMore] = useState(false);

    const loadMore = async () => {
        setIsLoadingMore(true);
        try {
            const res = await tenantPlanPurchaseHistoryListAction({skip: items.length});
            if (isResponseError(res)) {
                handleActionResponse(res);
                return;
            }
            setItems((prev) => [...prev, ...res.items]);
            setTotal(res.total);
        } finally {
            setIsLoadingMore(false);
        }
    };

    return (
        <Card className="mt-6">
            <CardHeader>
                <CardTitle className="text-lg">ประวัติการซื้อแผน</CardTitle>
            </CardHeader>
            <CardContent>
                {items.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีประวัติการซื้อแผน</p>
                ) : (
                    <>
                        <div className="space-y-3 sm:hidden">
                            {items.map((item) => (
                                <div key={item.id} className="space-y-1 rounded-lg border p-3 text-sm">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="font-medium text-foreground">{planLabel(item)}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {item.orderNo} · {KIND_LABEL[item.kind]} · {item.billingPeriodDays} วัน · ออกเมื่อ {formatDate(item.createdAt)}
                                            </p>
                                        </div>
                                        <StatusBadge item={item}/>
                                    </div>
                                    <p><Amount item={item}/></p>
                                    {outcomeText(item) && <p className="text-xs text-muted-foreground">{outcomeText(item)}</p>}
                                    <RowActions item={item} slipLoadingId={slipLoadingId} onCancel={onCancel} onViewSlip={onViewSlip}/>
                                </div>
                            ))}
                        </div>

                        <div className="hidden sm:block" data-testid="plan-history-table">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>เลขที่ใบ</TableHead>
                                        <TableHead>วันที่ออก</TableHead>
                                        <TableHead>แผน</TableHead>
                                        <TableHead>ประเภท</TableHead>
                                        <TableHead>ยอดโอน</TableHead>
                                        <TableHead>สถานะ</TableHead>
                                        <TableHead className="text-right"/>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {items.map((item) => (
                                        <TableRow key={item.id} data-testid={`plan-history-row-${item.id}`}>
                                            <TableCell className="whitespace-nowrap font-medium">{item.orderNo}</TableCell>
                                            <TableCell className="whitespace-nowrap">{formatDate(item.createdAt)}</TableCell>
                                            <TableCell>
                                                {planLabel(item)}
                                                <span className="block text-xs text-muted-foreground">{item.billingPeriodDays} วัน</span>
                                            </TableCell>
                                            <TableCell>{KIND_LABEL[item.kind]}</TableCell>
                                            <TableCell><Amount item={item}/></TableCell>
                                            <TableCell>
                                                <StatusBadge item={item}/>
                                                {outcomeText(item) && (
                                                    <span className="mt-1 block text-xs text-muted-foreground">{outcomeText(item)}</span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <RowActions item={item} slipLoadingId={slipLoadingId} onCancel={onCancel} onViewSlip={onViewSlip}/>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {items.length < total && (
                            <div className="mt-4 flex justify-center">
                                <Button variant="outline" size="sm" disabled={isLoadingMore} onClick={loadMore}>โหลดเพิ่ม</Button>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
