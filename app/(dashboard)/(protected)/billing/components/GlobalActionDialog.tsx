'use client'

import {t} from "i18next";
import {AlertTriangle} from "lucide-react";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {MessageKeyMap} from "@/messages";

interface GlobalActionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cycleStatus: 'DRAFT' | 'PUBLISHED' | 'PAID' | undefined;
    invoiceCount: number;
    isActing: boolean;
    onAction: () => void;
    // K9-3 — ไม่มีช่องทางชำระเงินที่เปิดใช้: เพิ่มบรรทัดเตือนตอนเผยแพร่ ปุ่มเผยแพร่ทำงานเหมือนเดิม (owner decision 1, 4)
    showNoPaymentWarning?: boolean;
}

export function GlobalActionDialog({open, onOpenChange, cycleStatus, invoiceCount, isActing, onAction, showNoPaymentWarning = false}: GlobalActionDialogProps) {
    const isDraft = cycleStatus === 'DRAFT';
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>ยืนยันการเปลี่ยนสถานะ</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm">
                        <p className="text-foreground">
                            {isDraft
                                ? `เผยแพร่รอบบิล — Invoice ทุกห้อง (${invoiceCount} รายการ) จะถูกเผยแพร่พร้อมกัน`
                                : `ยืนยันชำระเงิน — Invoice ทั้งหมด (${invoiceCount} รายการ) จะถูกบันทึกเป็นชำระแล้ว`}
                        </p>
                        {isDraft && showNoPaymentWarning && (
                            <p data-testid="publish-all-no-payment-warning" className="mt-2 flex items-start gap-2 text-amber-700">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
                                <span>{t(MessageKeyMap.content.paymentSetupNoPaymentWarning)}</span>
                            </p>
                        )}
                    </div>
                    <div className="flex justify-end gap-3">
                        <Button variant="outline" disabled={isActing} onClick={() => onOpenChange(false)}>
                            ยกเลิก
                        </Button>
                        <Button onClick={onAction} disabled={isActing}>
                            {isActing
                                ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>กำลังอัปเดต...</>
                                : isDraft ? 'เผยแพร่' : 'ยืนยันชำระแล้ว'}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
