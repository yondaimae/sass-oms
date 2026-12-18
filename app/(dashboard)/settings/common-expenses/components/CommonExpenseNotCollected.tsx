'use client'
import {useState} from "react";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Ban, Loader2} from "lucide-react";
import {t} from "i18next";
import {Button} from "@/components/ui/button";
import {MessageKeyMap} from "@/messages";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {commonExpenseNotCollectedSetAction} from "@/server/billing/infrastructure/actions/commonExpenseNotCollectedSet.action";

interface CommonExpenseNotCollectedProps {
    total: number;
    notCollected: boolean;
    onDone: () => void;
}

// APP-04a — หอที่ไม่มีค่าส่วนกลางผ่านขั้น 3 ได้โดยไม่ต้องสร้างรายการ 0 บาท (server ปฏิเสธถ้ายังมีรายการอยู่)
// ดู docs/feature/launch/phase1-sales-launch.md § 7
export function CommonExpenseNotCollected({total, notCollected, onDone}: CommonExpenseNotCollectedProps) {
    const [isLoading, setIsLoading] = useState(false);
    if (total > 0) return null;

    if (notCollected) {
        return (
            <p className="mb-4 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                {t(MessageKeyMap.content.commonExpenseNotCollectedActive)}
            </p>
        );
    }

    const handleClick = async () => {
        setIsLoading(true);
        try {
            handleActionResponse(await commonExpenseNotCollectedSetAction(), () => {
                onDone();
                void warnIfDraftBill();
            }, t(MessageKeyMap.success.save));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-dashed border-border p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">{t(MessageKeyMap.content.commonExpenseNotCollectedHint)}</p>
            <Button variant="outline" onClick={handleClick} disabled={isLoading} className="sm:w-auto">
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Ban className="mr-2 h-4 w-4"/>}
                {t(MessageKeyMap.content.commonExpenseNotCollectedButton)}
            </Button>
        </div>
    );
}
