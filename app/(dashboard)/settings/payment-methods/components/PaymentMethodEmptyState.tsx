import {Plus, Wallet} from "lucide-react";
import {t} from "i18next";
import {Button} from "@/components/ui/button";
import {Card, CardContent} from "@/components/ui/card";
import {MessageKeyMap} from "@/messages";

// K17 — หอที่ยังไม่มีช่องทาง: บอกว่าหน้านี้มีไว้ทำอะไร + ปุ่มเพิ่มปุ่มเดียว — ไม่มีคำว่าต้องใส่ก่อนส่งบิล
// (K9 owner decision 1) ดู docs/feature/settings/k17-payment-methods-mobile.md ข้อ 2
export function PaymentMethodEmptyState({onAdd}: { onAdd: () => void }) {
    return (
        <Card className="gap-0 border-dashed py-0 shadow-none" data-testid="payment-method-empty">
            <CardContent className="flex flex-col items-center px-4 py-8 text-center sm:px-8">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary-light)]">
                    <Wallet className="h-6 w-6 text-primary"/>
                </div>
                <h2 className="text-base font-semibold text-foreground">
                    {t(MessageKeyMap.content.paymentMethodEmptyTitle)}
                </h2>
                <p className="mt-2 max-w-md text-sm text-muted-foreground">
                    {t(MessageKeyMap.content.paymentMethodEmptyMessage)}
                </p>
                <p className="mt-2 max-w-md text-xs text-muted-foreground">
                    {t(MessageKeyMap.content.paymentMethodEmptyNote)}
                </p>
                <Button
                    onClick={onAdd}
                    className="mt-5 w-full bg-primary text-white hover:bg-[var(--primary-hover)] sm:w-auto"
                >
                    <Plus className="mr-2 h-4 w-4"/>
                    {t(MessageKeyMap.content.paymentMethodEmptyAddButton)}
                </Button>
            </CardContent>
        </Card>
    )
}
