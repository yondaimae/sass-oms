import {QrCode} from "lucide-react";
import {QRCodeSVG} from "qrcode.react";
import generatePayload from "promptpay-qr";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";

// K17 — ชิ้นแสดงผลที่ตาราง(desktop) กับการ์ด (มือถือ) ใช้ร่วมกัน ย้ายมาจาก page.tsx โดยไม่เปลี่ยนพฤติกรรม
// ดู docs/feature/settings/k17-payment-methods-mobile.md

export function paymentTypeLabel(type: IResponsePaymentMethod['type']): string {
    return type === 'PROMPTPAY_QR' ? 'พร้อมเพย์' : 'โอนผ่านธนาคาร';
}

export function StatusBadge({status}: { status: boolean }) {
    const styles = status ? "bg-[var(--primary-light)] text-primary" : "bg-[var(--accent-yellow-light)] text-[var(--accent-yellow)]"
    const dotStyles = status ? "bg-primary" : "bg-[var(--accent-yellow)]"
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles}`}>
            <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${dotStyles}`}/>
            {status ? "เปิดใช้งาน" : "ปิดใช้งาน"}
        </span>
    )
}

// thumbnail = QR ที่จะออกในใบแจ้งหนี้ (promptPayId / qrPayload) — แถว legacy ที่มีแค่รูป QR ยังแสดงรูปเดิมจนกว่าจะแก้ไข
// ดู docs/fix/billing/payment-method-qr-rules.md
export function QrThumbnail({item}: { item: IResponsePaymentMethod }) {
    const qrValue = item.type === 'BANK_TRANSFER'
        ? item.qrPayload
        : item.promptPayId ? generatePayload(item.promptPayId, {}) : null;
    return (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white">
            {qrValue ? (
                <QRCodeSVG value={qrValue} size={36}/>
            ) : item.qrImageUrl ? (
                <img src={item.qrImageUrl} alt={item.label} className="h-full w-full object-cover"/>
            ) : (
                <QrCode className="h-5 w-5 text-muted-foreground"/>
            )}
        </div>
    )
}

export function ChannelDetail({item}: { item: IResponsePaymentMethod }) {
    if (item.type === 'PROMPTPAY_QR') {
        return (
            <div className="flex items-center gap-2">
                <QrThumbnail item={item}/>
                {item.promptPayId && <span className="text-muted-foreground">{item.promptPayId}</span>}
            </div>
        )
    }
    return (
        <div className="flex items-center gap-2">
            <QrThumbnail item={item}/>
            <div className="text-muted-foreground">
                <p>{item.bankName}</p>
                <p className="text-xs">{item.accountName} · {item.accountNumber}</p>
            </div>
        </div>
    )
}
