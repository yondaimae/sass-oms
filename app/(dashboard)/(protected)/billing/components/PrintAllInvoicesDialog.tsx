'use client'

import {useState} from "react";
import {Printer} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Checkbox} from "@/components/ui/checkbox";
import {Label} from "@/components/ui/label";
import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from "@/server/billing/applications/dto/billingCycle.dto";
import {selectInvoicesToPrint} from "./tenantInvoiceView";

interface PrintAllInvoicesDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cyclePeriod: IResponseBillingCyclePeriod | null;
    onPrint: (invoices: IResponseInvoiceDetail[]) => void;
}

// ค่าตั้งต้นพิมพ์เฉพาะบิลที่เผยแพร่แล้วและยังไม่ชำระ — ติ๊ก "รวมที่ชำระแล้ว" เพิ่มบิลที่ชำระแล้ว (มีตราประทับ ไม่มี QR)
// บิลร่างไม่พิมพ์เด็ดขาด — docs/feature/billing/tenant-print-invoice.md D6
export function PrintAllInvoicesDialog({open, onOpenChange, cyclePeriod, onPrint}: PrintAllInvoicesDialogProps) {
    const [includePaid, setIncludePaid] = useState(false);
    const invoices = selectInvoicesToPrint(cyclePeriod, {includePaid});

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>พิมพ์ใบแจ้งหนี้ทั้งหมด</DialogTitle>
                    <DialogDescription>กระดาษ A4 แนวตั้ง แบ่งครึ่งเป็น A5 ตัดตามเส้นประ — ไม่รวมบิลร่าง</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="flex items-center gap-2">
                        <Checkbox
                            id="print-include-paid"
                            checked={includePaid}
                            onCheckedChange={(checked) => setIncludePaid(checked === true)}
                        />
                        <Label htmlFor="print-include-paid">รวมที่ชำระแล้ว</Label>
                    </div>
                    <p className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground">
                        จะพิมพ์ {invoices.length} ใบ{includePaid ? ' (บิลที่ชำระแล้วมีตรา "ชำระแล้ว" และไม่มี QR)' : ''}
                    </p>
                    <div className="flex justify-end gap-3">
                        <Button variant="outline" onClick={() => onOpenChange(false)}>ยกเลิก</Button>
                        <Button className="gap-1.5" disabled={invoices.length === 0} onClick={() => onPrint(invoices)}>
                            <Printer className="h-4 w-4"/>พิมพ์
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
