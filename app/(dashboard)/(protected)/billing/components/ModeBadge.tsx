'use client'

import {CheckCircle, Zap} from "lucide-react";
import {Badge} from "@/components/ui/badge";
import {InvoicePreviewMode} from "@/server/billing/applications/dto/invoicePreview.dto";

export function ModeBadge({mode}: { mode: InvoicePreviewMode }) {
    if (mode === 'FINALIZED') {
        return (
            <Badge className="gap-1.5 bg-green-100 text-green-700 hover:bg-green-100">
                <CheckCircle className="h-3 w-3"/>
                บิลที่ปิดรอบแล้ว
            </Badge>
        );
    }
    return (
        <Badge className="gap-1.5 bg-orange-100 text-orange-700 hover:bg-orange-100">
            <Zap className="h-3 w-3"/>
            Live Preview
        </Badge>
    );
}
