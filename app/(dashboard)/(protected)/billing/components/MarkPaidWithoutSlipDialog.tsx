'use client'

import {Banknote} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {invoiceMarkPaidAction} from "@/server/billing/infrastructure/actions/invoiceMarkPaid.action";
import {useFormAction} from "@/hooks/useFormAction";
import {formatCurrency} from "./billing.types";

interface MarkPaidWithoutSlipDialogProps {
    data: {roomNumber: string; invoiceId: string; invoiceAmount: number};
    onClose: () => void;
    onSuccess: () => void;
}

// ชำระรายห้องแบบไม่มีสลิป — เงินสด หรือผ่อนชำระที่ตกลงกันไว้และได้รับครบแล้ว (เฉพาะบิลห้องนี้ ไม่ใช่ทั้งรอบ)
// docs/fix/billing/confirm-payment-full-amount.md Rule F
export function MarkPaidWithoutSlipDialog({data, onClose, onSuccess}: MarkPaidWithoutSlipDialogProps) {
    const {isLoading, onSubmit} = useFormAction<void>(
        () => invoiceMarkPaidAction(data.invoiceId),
        () => {onSuccess(); onClose();},
        'บันทึกการชำระเงินสำเร็จ',
    );

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>ทำเครื่องหมายว่าชำระแล้ว — ห้อง {data.roomNumber}</DialogTitle>
                    <DialogDescription>
                        ใช้เมื่อได้รับเงินครบ {formatCurrency(data.invoiceAmount)} บาท แล้วโดยไม่มีสลิป เช่น จ่ายเงินสด
                        หรือผ่อนชำระที่ตกลงกันไว้และได้รับครบแล้ว — บิลห้องนี้จะเป็น &quot;ชำระแล้ว&quot; และแก้ไขบิลไม่ได้อีก
                    </DialogDescription>
                </DialogHeader>
                <div className="flex justify-end gap-3">
                    <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                    <Button type="button" disabled={isLoading} onClick={() => onSubmit()}>
                        <Banknote className="mr-2 h-4 w-4"/>ยืนยันชำระแล้ว
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
