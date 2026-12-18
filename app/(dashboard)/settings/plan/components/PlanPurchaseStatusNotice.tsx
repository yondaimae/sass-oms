import Link from "next/link";
import {Clock, FileText, XCircle} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import type {PlanPurchaseLatest} from "@/server/tenant/domain/repositories/tenant.repository";
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service";

interface PlanPurchaseStatusNoticeProps {
    latest: PlanPurchaseLatest | null;
    // ส่งมาเฉพาะเมื่อ caller มี purchase_plan — ไม่ส่ง = ไม่มีปุ่มยกเลิก/ลิงก์ใบ (server ยัง enforce permission เองอยู่แล้ว)
    onCancel?: (latest: PlanPurchaseLatest) => void;
}

// สถานะการซื้อล่าสุดของ tenant — แสดง "รอชำระ" (APP-18), "รอตรวจสอบ" และ "ถูกปฏิเสธ" (แถวเก่า) — อนุมัติแล้วสถานะแผนด้านบน
// สะท้อนอยู่แล้ว, ยกเลิกแล้วคือ owner ตั้งใจเอง, ใบรอชำระที่หมดอายุแล้วออกใบใหม่ได้เลย ไม่มีอะไรต้องแจ้ง
export function PlanPurchaseStatusNotice({latest, onCancel}: PlanPurchaseStatusNoticeProps) {
    if (!latest || latest.status === 'APPROVED' || latest.status === 'CANCELED') return null;

    const expiresAt = latest.expiresAt ? new Date(latest.expiresAt) : null;
    if (latest.status === 'AWAITING_PAYMENT') {
        if (isOrderExpired({status: latest.status, expiresAt}, new Date())) return null;
        return (
            <Card className="mb-6 border-primary/40 bg-primary/5" data-testid="plan-purchase-notice" data-status="AWAITING_PAYMENT">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
                    <FileText className="mt-0.5 hidden h-5 w-5 shrink-0 text-primary sm:block"/>
                    <div className="flex-1 text-sm">
                        <p className="font-semibold text-foreground">ใบสั่งซื้อ {latest.orderNo} รอชำระ</p>
                        <p className="mt-1 text-muted-foreground">
                            แผน {latest.planName} — ชำระเงินและแนบสลิปที่ใบสั่งซื้อ
                            {expiresAt && <> ภายใน {expiresAt.toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric'})}</>}
                        </p>
                        {latest.rejectReason && (
                            <p className="mt-1 text-destructive">สลิปก่อนหน้าไม่ผ่านการตรวจสอบ: {latest.rejectReason}</p>
                        )}
                    </div>
                    {onCancel && (
                        <Button asChild size="sm" className="shrink-0">
                            <Link href={`/settings/plan/orders/${latest.id}`}>ไปที่ใบสั่งซื้อ</Link>
                        </Button>
                    )}
                </CardContent>
            </Card>
        );
    }

    if (latest.status === 'PENDING') {
        return (
            <Card className="mb-6 border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10"
                  data-testid="plan-purchase-notice" data-status="PENDING">
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
                    <Clock className="mt-0.5 hidden h-5 w-5 shrink-0 text-amber-600 sm:block"/>
                    <div className="flex-1 text-sm">
                        <p className="font-semibold text-foreground">ส่งสลิปแล้ว รอเจ้าหน้าที่ตรวจสอบ</p>
                        <p className="mt-1 text-muted-foreground">
                            ใบสั่งซื้อ {latest.orderNo} (แผน {latest.planName}) กำลังรอการตรวจสอบ แผนของคุณจะเปลี่ยนหลังได้รับการอนุมัติ
                            และจะส่งอีเมลแจ้งผลให้ทราบ
                        </p>
                    </div>
                    {/* BR-25: แนบสลิปแล้วยกเลิกเองไม่ได้ — รอแอดมินตรวจ */}
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="mb-6 border-destructive" data-testid="plan-purchase-notice" data-status="REJECTED">
            <CardContent className="flex items-start gap-3 py-4">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive"/>
                <div className="text-sm">
                    <p className="font-semibold text-foreground">รายการซื้อแผน {latest.planName} ไม่ได้รับการอนุมัติ</p>
                    <p className="mt-1 text-muted-foreground">เหตุผล: {latest.rejectReason ?? '-'}</p>
                    <p className="mt-1 text-muted-foreground">คุณสามารถเลือกแผนแล้วออกใบสั่งซื้อใหม่ได้อีกครั้ง</p>
                </div>
            </CardContent>
        </Card>
    );
}
