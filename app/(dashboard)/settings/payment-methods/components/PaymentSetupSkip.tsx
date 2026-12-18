'use client'
import {useState} from "react";
import {ArrowRight, Loader2} from "lucide-react";
import {t} from "i18next";
import {Button} from "@/components/ui/button";
import {MessageKeyMap} from "@/messages";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {paymentSetupSkipAction} from "@/server/billing/infrastructure/actions/paymentSetupSkip.action";

interface PaymentSetupSkipProps {
    total: number;
    // ขั้นช่องทางชำระเงินเสร็จแล้ว (เคยมีช่องทาง หรือข้ามไว้) — มาจาก checklist ของ layout
    paymentStepDone: boolean;
    onSkipped: () => void;
}

// K9-1 — ข้ามขั้นช่องทางชำระเงินได้เฉพาะตอนตั้งค่าครั้งแรกที่ยังไม่มีช่องทาง (ขั้นอื่นยังบังคับเหมือนเดิม)
// ดู docs/keen/k9-onboarding-skip-payment-plan.md
export function PaymentSetupSkip({total, paymentStepDone, onSkipped}: PaymentSetupSkipProps) {
    const [isLoading, setIsLoading] = useState(false);
    if (total > 0 || paymentStepDone) return null;

    const handleClick = async () => {
        setIsLoading(true);
        try {
            handleActionResponse(await paymentSetupSkipAction(), onSkipped, t(MessageKeyMap.success.save));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-dashed border-border p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">{t(MessageKeyMap.content.paymentSetupExplanation)}</p>
            <Button variant="outline" onClick={handleClick} disabled={isLoading} className="sm:w-auto">
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <ArrowRight className="mr-2 h-4 w-4"/>}
                {t(MessageKeyMap.content.paymentSetupSkipButton)}
            </Button>
        </div>
    );
}
