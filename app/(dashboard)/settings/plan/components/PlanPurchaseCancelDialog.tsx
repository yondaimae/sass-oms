'use client'

import {Button} from "@/components/ui/button";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {useFormAction} from "@/hooks/useFormAction";
import {tenantPlanPurchaseCancelAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseCancel.action";

interface PlanPurchaseCancelDialogProps {
    purchase: { id: string; planName: string };
    onClose: () => void;
    onSuccess: () => void;
}

// ยืนยันก่อนยกเลิกใบสั่งซื้อที่รอชำระ (BR-25: แนบสลิปแล้วยกเลิกไม่ได้) — ถ้าสถานะเปลี่ยนไปก่อน server ตอบ 409 แล้ว toast แจ้ง (ไม่ refresh)
export function PlanPurchaseCancelDialog({purchase, onClose, onSuccess}: PlanPurchaseCancelDialogProps) {
    const {isLoading, onSubmit} = useFormAction<{ purchaseId: string }>(
        (data) => tenantPlanPurchaseCancelAction(data),
        () => {
            onSuccess();
            onClose();
        },
        'ยกเลิกใบสั่งซื้อแล้ว',
    );

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>ยกเลิกใบสั่งซื้อแผน</DialogTitle>
                    <DialogDescription>
                        ยกเลิกใบสั่งซื้อแผน {purchase.planName}? คุณสามารถออกใบสั่งซื้อใหม่ได้ทันที
                    </DialogDescription>
                </DialogHeader>
                {/* ยอดของรายการที่ยกเลิกไม่ถูกเก็บไว้ใช้ต่อ — กัน owner สงสัยว่าทำไมอัปเกรดรอบใหม่ราคาไม่เท่าเดิม
                    (ดู docs/feature/tenant/plan-purchase-history-cancel.md) */}
                <p data-testid="cancel-reprice-note" className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                    หากออกใบใหม่ ยอดที่ต้องชำระจะคำนวณใหม่ตามวันที่เหลือ ณ วันที่ออกใบ — ส่วนลดการอัปเกรดจากวันที่เหลือของแผนเดิม
                    ลดลงทุกวัน ยอดจึงอาจไม่เท่ากับรายการนี้
                </p>
                <DialogFooter>
                    <Button variant="outline" disabled={isLoading} onClick={onClose}>ไม่ยกเลิก</Button>
                    <Button variant="destructive" disabled={isLoading} onClick={() => onSubmit({purchaseId: purchase.id})}>
                        ยืนยันยกเลิก
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
