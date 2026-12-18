'use client'

import {MessageCircle} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";

// ลิงก์ LINE OA ของเจ้าหน้าที่ (ตั้งที่ /admin/payment-settings) — ไม่มีลิงก์ = ไม่แสดงอะไร
export function SupportLineLink({url}: { url: string | null | undefined }) {
    if (!url) return null;
    return (
        <a href={url} target="_blank" rel="noopener noreferrer"
           className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <MessageCircle className="h-4 w-4"/>{t(MessageKeyMap.content.paymentChannelLine)}
        </a>
    );
}
