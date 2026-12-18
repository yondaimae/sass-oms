'use client'
import {AlertTriangle} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";

// APP-04a — ขั้นตั้งค่าผ่านได้เมื่อมีอัตราอย่างเดียว (เผื่อหอที่เหมาค่าน้ำ) จึงแค่เตือน ไม่บล็อก
// ไม่มีอัตราเลย = ไม่เตือน (เช็คลิสต์ตั้งค่าครั้งแรกบอกอยู่แล้ว) ดู docs/feature/launch/phase1-sales-launch.md § 7
export function UtilityRateCoverageWarning({types}: { types: string[] }) {
    if (types.length === 0) return null;
    const missing = [
        !types.includes('WATER') && t(MessageKeyMap.content.utilityRateWater),
        !types.includes('ELECTRIC') && t(MessageKeyMap.content.utilityRateElectric),
    ].filter(Boolean).join(' และ');
    if (!missing) return null;

    return (
        <div role="status"
             className="mb-4 flex items-start gap-2 rounded-lg border border-[var(--accent-yellow)] bg-[var(--accent-yellow-light)] p-3 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-yellow)]"/>
            <p>{t(MessageKeyMap.content.utilityRateMissingWarning, {missing})}</p>
        </div>
    );
}
