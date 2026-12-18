'use client'

import {AlertTriangle, Lock} from "lucide-react";
import Link from "next/link";

interface MeterRecordAlertsProps {
    isRecordAllowed: boolean;
    isBillingLocked: boolean;
    // ห้องที่ล็อกเพราะมีบิลของเดือนนี้ — แยกบิลร่างกับบิลที่เผยแพร่แล้ว เพราะทางแก้ต่างกัน (docs/fix/meter/meter-reading-correction.md)
    draftRoomNames?: string[];
    publishedRoomNames?: string[];
}

export function MeterRecordAlerts({isRecordAllowed, isBillingLocked, draftRoomNames = [], publishedRoomNames = []}: MeterRecordAlertsProps) {
    return (
        <>
            {!isRecordAllowed && (
                <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                    <span>
                        ยังไม่ถึงวันที่กำหนดสำหรับการบันทึกข้อมูลมิเตอร์ หากต้องการบันทึกข้อมูลมิเตอร์ให้แก้ไขที่{" "}
                        <Link
                            href="/settings/billing-config"
                            className="font-medium underline underline-offset-2 hover:text-amber-900"
                        >
                            settings/billing-config
                        </Link>
                    </span>
                </div>
            )}

            {isBillingLocked && (
                <div className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-500"/>
                    <span>
                        {/* บิลร่างแก้ที่ต้นทาง (ลบบิลร่าง → จดใหม่ → สร้างใหม่) บิลที่เผยแพร่แล้วแก้ที่บิล
                            ดู docs/fix/billing/draft-removals-and-charge-month.md */}
                        มีการออกบิลสำหรับรอบนี้แล้ว ไม่สามารถแก้ไขข้อมูลมิเตอร์ที่นี่ได้ — บิลร่าง: ลบบิลร่างของห้องนั้นที่หน้า{" "}
                        <Link
                            href="/billing"
                            className="font-medium underline underline-offset-2 hover:text-red-900"
                        >
                            Billing
                        </Link>
                        {" "}แล้วจดใหม่ · บิลที่เผยแพร่แล้ว: แก้ผ่าน แก้ไขบิล
                    </span>
                </div>
            )}

            {draftRoomNames.length > 0 && (
                <div data-testid="meter-draft-bill-notice"
                     className="mb-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                    <span>
                        ห้อง {draftRoomNames.join(", ")} มีบิลร่างของเดือนนี้แล้ว ถ้าเลขมิเตอร์ผิด: ไปหน้า{" "}
                        <Link href="/billing" className="font-medium underline underline-offset-2 hover:text-amber-900">บิล</Link>
                        {" "}→ ลบบิลร่างของห้องนั้น → กลับมาแก้เลขที่หน้านี้ → สร้างบิลใหม่
                    </span>
                </div>
            )}

            {publishedRoomNames.length > 0 && (
                <div data-testid="meter-published-bill-notice"
                     className="mb-4 flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sky-500"/>
                    <span>
                        ห้อง {publishedRoomNames.join(", ")} ส่งบิลแล้ว ถ้าเลขมิเตอร์ผิด: แก้ผ่าน &quot;แก้ไขบิล&quot; ที่หน้า{" "}
                        <Link href="/billing" className="font-medium underline underline-offset-2 hover:text-sky-900">บิล</Link>
                        {" "}(บิลที่ชำระแล้วแก้ไม่ได้)
                    </span>
                </div>
            )}
        </>
    );
}
