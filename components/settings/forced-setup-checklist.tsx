'use client'

import Link from "next/link";
import {CheckCircle2, Circle} from "lucide-react";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Progress} from "@/components/ui/progress";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {REQUIRED_SETTINGS_PAGES} from "@/components/settings/settingsHome";

interface ForcedSetupChecklistProps {
    checklist: IResponseOnboardingChecklistStatus | null;
}

interface ChecklistItem {
    label: string;
    href: string;
    // สิทธิ์ view_* ที่หน้านั้นเรียก useRequirePermission — มาจาก REQUIRED_SETTINGS_PAGES (รายการเดียวกับ /settings)
    permission: string;
    done: boolean;
}

// ไม่มีปุ่มปิด/ข้าม ต่างจาก SetupReminderChecklist เดิม — แสดงตลอดจนกว่าจะครบทุกข้อ (บังคับจริง ไม่ใช่แค่เตือน)
export default function ForcedSetupChecklist({checklist}: ForcedSetupChecklistProps) {
    // B1 — role ที่เปิดหน้านั้นไม่ได้ (OPERATOR) ไม่เห็นลิงก์ (กดแล้วเด้ง access-denied) เห็นเป็นข้อความรอเจ้าของร้านแทน
    // permission มาจาก context ที่ layout อ่านสดจาก DB (UX เท่านั้น — หน้าเอง gate ด้วย useRequirePermission อยู่แล้ว)
    const {hasPermission} = useDashboardProfile();
    // ขั้นบังคับของร้านขนม: ข้อมูลร้าน · สินค้าและตัวเลือก (B2) — B3 จะเพิ่มแพ็ก (docs/feature/bakery/B2-products-attributes.md)
    const items: ChecklistItem[] = REQUIRED_SETTINGS_PAGES.map((page) => ({
        label: page.label,
        href: page.href,
        permission: page.permission,
        done: checklist?.[page.key] ?? false,
    }));
    const doneCount = items.filter((item) => item.done).length;
    const progressPercent = Math.round((doneCount / items.length) * 100);

    return (
        <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="space-y-3">
                <CardTitle className="text-base">ตั้งค่าร้านให้ครบก่อนเริ่มใช้งาน</CardTitle>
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
                            ) : !hasPermission(item.permission) ? (
                                <span className="text-foreground">
                                    <span>{item.label}</span>
                                    <span className="ml-1 text-muted-foreground">(รอเจ้าของร้านตั้งค่า)</span>
                                </span>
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
