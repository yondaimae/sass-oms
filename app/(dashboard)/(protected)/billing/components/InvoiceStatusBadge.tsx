'use client'

import {Badge} from "@/components/ui/badge";
import {IResponseInvoice} from "@/server/billing/applications/dto/billingCycle.dto";

export function InvoiceStatusBadge({status}: { status: IResponseInvoice['status'] }) {
    if (status === 'PAID') return <Badge className="bg-green-100 text-green-700 hover:bg-green-100">ชำระแล้ว</Badge>;
    if (status === 'PUBLISHED') return <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">ส่งบิลแล้ว</Badge>;
    return <Badge variant="secondary">ร่าง</Badge>;
}
