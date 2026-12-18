'use client'

import {useEffect} from "react";
import Link from "next/link";
import {ArrowLeft, Printer} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {Button} from "@/components/ui/button";
import type {TenantPlanReceiptReadResult} from "@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.orchestrator";
import {PlanReceiptSheet} from "../../../components/PlanReceiptSheet";

interface ReceiptPageClientProps {
    purchaseId: string;
    // null = เปิดไม่ได้ (ไม่มีสิทธิ์ purchase_plan / โหลดไม่สำเร็จ)
    result: TenantPlanReceiptReadResult | null;
}

// D3 — PDF ด้วยหน้าพิมพ์ของเบราว์เซอร์ ("บันทึกเป็น PDF") ชื่อไฟล์มาจาก document.title docs/feature/tenant/plan-purchase-receipt.md
export function ReceiptPageClient({purchaseId, result}: ReceiptPageClientProps) {
    const receiptNo = result?.receipt.receiptNo;
    useEffect(() => {
        if (!receiptNo) return;
        const previous = document.title;
        document.title = `${t(MessageKeyMap.content.receiptTitle)}-${receiptNo}`;
        return () => {
            document.title = previous;
        };
    }, [receiptNo]);

    if (!result) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{t(MessageKeyMap.content.receiptLoadError)}</p>;
    }

    return (
        <>
            {/* @page เป็น global at-rule — ใบเสร็จ 1 หน้า A4 แนวตั้ง */}
            <style>{`@page { size: A4 portrait; margin: 15mm; }`}</style>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <Link href={`/settings/plan/orders/${purchaseId}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4"/>{t(MessageKeyMap.content.receiptBack)}
                </Link>
                <div className="flex flex-col items-end gap-1">
                    <Button size="sm" onClick={() => window.print()}>
                        <Printer className="mr-1 h-4 w-4"/>{t(MessageKeyMap.content.receiptPrint)}
                    </Button>
                    <p className="text-xs text-muted-foreground">{t(MessageKeyMap.content.receiptPrintHint)}</p>
                </div>
            </div>
            <PlanReceiptSheet receipt={result.receipt} replacedReceiptNo={result.replacedReceiptNo}/>
        </>
    );
}
