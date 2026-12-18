'use client'

import Link from "next/link";
import {t} from "i18next";
import {AlertTriangle} from "lucide-react";
import {MessageKeyMap} from "@/messages";

// K9-3 — แถบเหลืองถาวรในหน้าออกบิลเมื่อไม่มีช่องทางชำระเงินที่เปิดใช้ (owner decision 4) ไม่บล็อกอะไร ปิดเองไม่ได้
// รูปแบบเดียวกับข้อความวันตัดรอบใน BillingPageClient — ดู docs/keen/k9-onboarding-skip-payment-plan.md §K9-3
export function PaymentInfoAlert() {
    return (
        <div
            data-testid="payment-info-alert"
            className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
            <AlertTriangle className="h-4 w-4 shrink-0"/>
            <span className="min-w-0 flex-1">{t(MessageKeyMap.content.paymentSetupNoPaymentWarning)}</span>
            <Link href="/settings/payment-methods" className="shrink-0 font-medium underline underline-offset-2 hover:text-amber-800">
                {t(MessageKeyMap.content.paymentSetupOwnerPlaceholderLink)}
            </Link>
        </div>
    );
}
