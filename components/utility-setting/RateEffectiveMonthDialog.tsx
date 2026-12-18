'use client'
import * as React from "react";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {rateMonthLabel as monthLabel} from "@/components/utility-setting/rateMonth";
import {RateEffectiveFrom, UtilityRateChangePreview} from "@/server/billing/applications/dto/utilitySetting.dto";

interface RateEffectiveMonthDialogProps {
    preview: UtilityRateChangePreview | null;
    disabled?: boolean;
    onChoose: (effectiveFrom: RateEffectiveFrom) => void;
    onCancel: () => void;
}

// "อัตราใหม่นี้เริ่มใช้เดือนไหน?" — เดือนล่าสุดที่จดมิเตอร์ หรือเดือนถัดไป (docs/fix/billing/rate-change-flow.md D2 / Rule C)
export function RateEffectiveMonthDialog({preview, disabled, onChoose, onCancel}: RateEffectiveMonthDialogProps) {
    if (!preview) return null;
    const {cycleMonth, cycleYear, roomCount} = preview;
    const latest = monthLabel(cycleMonth, cycleYear);
    const next = cycleMonth === 12 ? monthLabel(1, cycleYear + 1) : monthLabel(cycleMonth + 1, cycleYear);

    return (
        <Dialog open onOpenChange={(open) => !open && onCancel()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>อัตราใหม่นี้เริ่มใช้เดือนไหน?</DialogTitle>
                    <DialogDescription>บิลที่เผยแพร่แล้วไม่เปลี่ยน ไม่ว่าเลือกเดือนไหน</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <Button variant="outline" className="h-auto w-full flex-col items-start whitespace-normal py-3 text-left"
                            disabled={disabled} onClick={() => onChoose('LATEST_READING_MONTH')}>
                        <span className="font-semibold">เริ่ม {latest} (เดือนล่าสุดที่จดมิเตอร์)</span>
                        <span className="text-sm text-muted-foreground">
                            {roomCount > 0
                                ? `เลขมิเตอร์ของ ${roomCount} ห้องจะเปลี่ยนเป็นราคาใหม่ บิลร่างที่ใช้เลขเดิมต้องสร้างใหม่ก่อนเผยแพร่`
                                : 'ไม่มีเลขมิเตอร์ที่ต้องเปลี่ยนราคา'}
                        </span>
                    </Button>
                    <Button variant="outline" className="h-auto w-full flex-col items-start whitespace-normal py-3 text-left"
                            disabled={disabled} onClick={() => onChoose('NEXT_MONTH')}>
                        <span className="font-semibold">เริ่ม {next} (เดือนถัดไป)</span>
                        <span className="text-sm text-muted-foreground">เลขมิเตอร์ของเดือนล่าสุดคงราคาเดิม</span>
                    </Button>
                </div>
                <DialogFooter>
                    <Button variant="ghost" disabled={disabled} onClick={onCancel}>ยกเลิก</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
