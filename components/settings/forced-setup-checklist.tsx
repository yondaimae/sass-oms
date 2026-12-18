'use client'

import Link from "next/link";
import {CheckCircle2, Circle} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Progress} from "@/components/ui/progress";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";

interface ForcedSetupChecklistProps {
    checklist: IResponseOnboardingChecklistStatus | null;
}

interface ChecklistItem {
    label: string;
    href: string;
    done: boolean;
}

// ไม่มีปุ่มปิด/ข้าม ต่างจาก SetupReminderChecklist เดิม — แสดงตลอดจนกว่าจะครบทุกข้อ (บังคับจริง ไม่ใช่แค่เตือน)
export default function ForcedSetupChecklist({checklist}: ForcedSetupChecklistProps) {
    const items: ChecklistItem[] = [
        {label: "ข้อมูลหอพัก", href: "/settings/information", done: checklist?.hasWorkSpaceProfile ?? false},
        {label: "ช่องทางการชำระเงิน", href: "/settings/payment-methods", done: checklist?.hasPaymentMethod ?? false},
        {label: "ค่าใช้จ่ายส่วนกลาง", href: "/settings/common-expenses", done: checklist?.hasCommonExpense ?? false},
        {label: "ค่าสาธารณูปโภค", href: "/settings/utility-rates", done: checklist?.hasUtilitySetting ?? false},
        {label: "รอบบิล", href: "/settings/billing-config", done: checklist?.hasBillingConfig ?? false},
        {label: "สร้างห้องพัก", href: "/settings/rooms", done: checklist?.hasRoom ?? false},
    ];
    const doneCount = items.filter((item) => item.done).length;
    const progressPercent = Math.round((doneCount / items.length) * 100);

    return (
        <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="space-y-3">
                <CardTitle className="text-base">ตั้งค่าหอพักให้ครบก่อนเริ่มใช้งาน</CardTitle>
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">ความคืบหน้า</span>
                        <span className="font-medium text-foreground">{doneCount} / {items.length} ขั้นตอน</span>
                    </div>
                    <Progress value={progressPercent}/>
                </div>
            </CardHeader>
            <CardContent>
                <ul className="space-y-2">
                    {items.map((item) => (
                        <li key={item.href} className="flex items-center gap-2 text-sm">
                            {item.done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary"/>
                            ) : (
                                <Circle className="h-4 w-4 shrink-0 text-muted-foreground"/>
                            )}
                            {item.done ? (
                                <span className="text-muted-foreground line-through">{item.label}</span>
                            ) : (
                                <Link href={item.href} className="text-foreground underline-offset-4 hover:underline">
                                    {item.label}
                                </Link>
                            )}
                        </li>
                    ))}
                </ul>
            </CardContent>
        </Card>
    );
}
