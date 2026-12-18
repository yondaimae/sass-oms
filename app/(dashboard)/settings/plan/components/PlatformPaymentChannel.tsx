'use client'

import {QRCodeSVG} from "qrcode.react";
import generatePayload from "promptpay-qr";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {PlatformPaymentChannel as PaymentChannel} from "@/server/tenant/domain/contracts/platformPaymentChannel.repository";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {SupportLineLink} from "./SupportLineLink";

interface PlatformPaymentChannelProps {
    // null = แอดมินยังไม่ตั้ง หรือโหลดไม่ได้
    channel: PaymentChannel | null;
    // ยอดที่ต้องโอนจริง (หลังหักส่วนลดอัปเกรด) — ใส่ใน QR พร้อมเพย์ (Rule A)
    amount: number;
}

// APP-01 — บัญชี/QR พร้อมเพย์ของแพลตฟอร์มที่ลูกค้าโอนค่าแผน (docs/feature/launch/phase1-sales-launch.md § 2)
export function PlatformPaymentChannel({channel, amount}: PlatformPaymentChannelProps) {
    const lineLink = <SupportLineLink url={channel?.lineOaUrl}/>;

    if (!channel || (!channel.accountNumber && !channel.promptPayId)) {
        return (
            <div data-testid="payment-channel-not-ready" className="space-y-2 rounded-lg border border-dashed border-border p-3 text-sm">
                <p className="text-muted-foreground">{t(MessageKeyMap.content.paymentChannelNotReady)}</p>
                {lineLink}
            </div>
        );
    }

    const rows = [
        {label: MessageKeyMap.content.paymentChannelBank, value: channel.bankName},
        {label: MessageKeyMap.content.paymentChannelAccountName, value: channel.accountName},
        {label: MessageKeyMap.content.paymentChannelAccountNumber, value: channel.accountNumber},
    ].filter((row) => row.value);

    return (
        <div data-testid="payment-channel" className="space-y-3 rounded-lg border border-border p-3 text-sm">
            <p className="font-medium text-foreground">{t(MessageKeyMap.content.paymentChannelTitle)}</p>
            {rows.length > 0 && (
                <dl className="space-y-1">
                    {rows.map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{t(row.label)}</dt>
                            <dd className="text-right font-medium text-foreground">{row.value}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {channel.promptPayId && (
                <div className="flex flex-col items-center gap-2 border-t border-border pt-3">
                    <div className="rounded-md bg-white p-2">
                        <QRCodeSVG value={generatePayload(channel.promptPayId, {amount})} size={160}/>
                    </div>
                    <p className="text-center text-xs text-muted-foreground">
                        {t(MessageKeyMap.content.paymentChannelPromptPay, {value: formatCurrency(amount)})}
                    </p>
                </div>
            )}
            {lineLink}
        </div>
    );
}
