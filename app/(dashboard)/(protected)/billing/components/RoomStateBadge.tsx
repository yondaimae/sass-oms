import {Badge} from "@/components/ui/badge";

// ห้องที่มีบิลในรอบแต่ตอนนี้ไม่มีผู้เช่าแล้ว — บิลยังนับในยอดและรับชำระได้ docs/fix/billing/past-month-rooms-with-bills.md
const LABEL = {
    VACANT: 'ห้องว่างแล้ว (ผู้เช่าย้ายออก)',
    DELETED: 'ห้องถูกลบแล้ว',
} as const;

export function RoomStateBadge({roomState}: { roomState?: 'VACANT' | 'DELETED' }) {
    if (!roomState) return null;
    return (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 font-normal">
            {LABEL[roomState]}
        </Badge>
    );
}
