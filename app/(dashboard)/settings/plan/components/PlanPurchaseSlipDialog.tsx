'use client'

import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";

interface PlanPurchaseSlipDialogProps {
    planName: string;
    // sign มาแล้วตอนกดปุ่ม (ลิงก์อายุ 5 นาที) — dialog แค่แสดงผล ไม่ fetch เอง (effect ใน dev รันซ้ำ 2 รอบ = sign ซ้ำ)
    signedUrl: string;
    onClose: () => void;
}

export function PlanPurchaseSlipDialog({planName, signedUrl, onClose}: PlanPurchaseSlipDialogProps) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>สลิปการชำระเงิน</DialogTitle>
                    <DialogDescription>แผน {planName}</DialogDescription>
                </DialogHeader>
                <img src={signedUrl} alt={`สลิปแผน ${planName}`} className="max-h-[70vh] w-full object-contain"/>
            </DialogContent>
        </Dialog>
    );
}
