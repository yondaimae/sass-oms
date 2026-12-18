'use client'

import {QRCodeSVG} from "qrcode.react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {formatCurrency, getItemIcon} from "./billing.types";
import {InvoiceMeterTable} from "./InvoiceMeterTable";
import {resolvePaymentQr} from "./paymentQr";
import {imageTextLines} from "./imageTextLines";
import {TenantInvoiceView} from "./tenantInvoiceView";

export interface TenantInvoiceWorkSpace {
    name: string;
    address?: string | null;
    phone?: string | null;
    mobile?: string | null;
    logoUrl?: string | null;
}

interface TenantInvoiceProps {
    view: TenantInvoiceView;
    workSpace: TenantInvoiceWorkSpace;
    paymentMethods: IResponsePaymentMethod[];
    // print = ครึ่ง A4 (A5) ผ่าน window.print(), image = รูปแชร์ 540px (×2 = 1080px) ให้อ่านบนมือถือได้
    // ขนาดทุกอย่างเป็น em — แต่ละ variant ตั้งแค่ font-size ฐานกับการจัดวาง (docs/feature/billing/tenant-print-invoice.md)
    variant: 'print' | 'image';
}

const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${formatCurrency(Math.abs(value))}`;

// ใบแจ้งหนี้ของผู้เช่า — ไม่มีป้ายสถานะ, บิลที่ชำระแล้วมีตราประทับ "ชำระแล้ว" และไม่มี QR/เลขบัญชี กันจ่ายซ้ำ (D6)
export function TenantInvoice({view, workSpace, paymentMethods, variant}: TenantInvoiceProps) {
    const isImage = variant === 'image';
    const phone = workSpace.phone || workSpace.mobile;

    return (
        <section
            data-testid="tenant-invoice"
            // รูปแชร์: html-to-image คัดลอกความกว้างที่วัดได้บนจอไปด้วย แล้ว font ในรูปกว้างกว่านิดหน่อย — ข้อความสั้นที่พอดีบนจอ
            // จะขึ้นบรรทัดใหม่ทับแถวถัดไปในรูป จึงห้ามตัดบรรทัดทั้งใบ ยกเว้นที่อยู่/หมายเหตุที่ยาวได้จริง
            // print-color-adjust สืบทอดทั้งใบ — วงกลมโลโก้กับแถบยอดรวมพิมพ์ออกแม้ไม่ได้ติ๊ก "Background graphics"
            // (docs/fix/billing/invoice-image-print-polish.md ข้อ 4)
            className={`flex flex-col bg-white font-sans text-slate-900 [print-color-adjust:exact] [-webkit-print-color-adjust:exact] ${isImage ? "w-[540px] whitespace-nowrap px-[22px] pt-[24px] pb-[18px] text-[13px]" : "h-full"}`}
        >
            <header className={`flex justify-between gap-[1.2em] border-b-[0.15em] border-slate-900 pb-[0.6em] ${isImage ? "flex-col" : ""}`}>
                <div className="flex items-center gap-[0.7em]">
                    {workSpace.logoUrl ? (
                        <img src={workSpace.logoUrl} alt={workSpace.name} crossOrigin="anonymous" className="size-[3.2em] shrink-0 rounded-full object-cover"/>
                    ) : (
                        <div className="flex size-[3.2em] shrink-0 items-center justify-center rounded-full bg-[#00cba9] text-[1.3em] font-bold text-white">
                            {workSpace.name.charAt(0)}
                        </div>
                    )}
                    <div className="leading-[1.35]">
                        <p className="text-[1.5em] font-bold">{workSpace.name}</p>
                        {workSpace.address && <p className="whitespace-normal text-[0.92em] text-slate-600">{workSpace.address}</p>}
                        {phone && <p className="text-[0.92em] text-slate-600">{`โทร ${phone}`}</p>}
                    </div>
                </div>
                <div className={`shrink-0 ${isImage ? "flex items-baseline justify-between" : "text-right"}`}>
                    <p className="text-[1.75em] font-bold">ใบแจ้งหนี้</p>
                    <table className="ml-auto">
                        <tbody>
                            <tr>
                                <td className="pl-[0.8em] text-slate-500">เลขที่</td>
                                <td className="pl-[0.8em]">{view.invoiceNumber}</td>
                            </tr>
                            {view.issueDate && (
                                <tr>
                                    <td className="pl-[0.8em] text-slate-500">วันที่ออก</td>
                                    <td className="pl-[0.8em]">{view.issueDate}</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </header>

            <div className="my-[0.6em] flex flex-wrap justify-between gap-x-[0.8em] rounded-[0.4em] bg-slate-100 px-[0.8em] py-[0.45em] text-[1.1em]">
                <span>ห้อง <b data-testid="tenant-invoice-room">{view.roomName}</b></span>
                <span>รอบบิล <b>{view.billingMonth}</b></span>
                {view.dueDate && (
                    <span data-testid="tenant-invoice-due">ชำระภายใน <b className="text-red-700">{view.dueDate}</b></span>
                )}
            </div>

            <div className={`flex min-h-0 flex-1 gap-[1.2em] ${isImage ? "flex-col" : ""}`}>
                <div className="flex flex-1 flex-col gap-[0.5em]">
                    {view.meterRows.length > 0 && (
                        <InvoiceMeterTable
                            rows={view.meterRows}
                            showUnitPrice
                            rowTestIdPrefix="tenant-meter"
                            tableClassName="w-full border-collapse"
                            headClassName="border-b border-slate-300 px-[0.25em] py-[0.2em] text-[0.9em] font-semibold text-slate-600"
                            cellClassName="border-b border-slate-100 px-[0.25em] py-[0.18em]"
                        />
                    )}

                    <table className="w-full border-collapse">
                        <thead>
                            <tr>
                                <th className="border-b border-slate-300 px-[0.25em] py-[0.2em] text-left text-[0.9em] font-semibold text-slate-600">รายการ</th>
                                <th className="border-b border-slate-300 px-[0.25em] py-[0.2em] text-right text-[0.9em] font-semibold text-slate-600">จำนวนเงิน (บาท)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {view.items.map((item, index) => {
                                const Icon = getItemIcon(item);
                                return (
                                    <tr key={item.id ?? index}>
                                        <td className="border-b border-slate-100 px-[0.25em] py-[0.18em]">
                                            <span className="inline-flex items-center gap-[0.3em]">
                                                <Icon className="size-[1em] shrink-0 text-slate-500"/>
                                                <span>{item.name}</span>
                                            </span>
                                        </td>
                                        <td className={`border-b border-slate-100 px-[0.25em] py-[0.18em] text-right tabular-nums ${item.amount < 0 ? "text-red-700" : ""}`}>
                                            {item.amount < 0 ? signed(item.amount) : formatCurrency(item.amount)}
                                        </td>
                                    </tr>
                                );
                            })}
                            {view.rounding !== 0 && (
                                <tr data-testid="tenant-invoice-rounding" className="italic text-slate-500">
                                    <td className="border-b border-slate-100 px-[0.25em] py-[0.18em]">ปัดเศษ</td>
                                    <td className="border-b border-slate-100 px-[0.25em] py-[0.18em] text-right tabular-nums">{signed(view.rounding)}</td>
                                </tr>
                            )}
                        </tbody>
                    </table>

                    <div
                        data-testid="tenant-invoice-total"
                        className={`flex justify-between rounded-[0.4em] px-[0.8em] py-[0.5em] text-[1.3em] font-bold ${isImage ? "mt-[0.4em]" : "mt-auto"} ${view.isPaid ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700"}`}
                    >
                        <span>{view.isPaid ? 'ยอดบิล (ชำระแล้ว)' : 'ยอดที่ต้องชำระ'}</span>
                        <span>{`${formatCurrency(view.payable)} บาท`}</span>
                    </div>
                </div>

                <div
                    className={`flex flex-col items-center gap-[0.25em] border-dashed border-slate-300 ${isImage ? "mt-[0.4em] w-full border-t pt-[0.8em]" : "w-[13em] border-l pl-[1em]"}`}
                >
                    {view.isPaid ? (
                        <div
                            data-testid="tenant-invoice-paid-stamp"
                            className={`-rotate-[8deg] rounded-[0.5em] border-[0.22em] border-green-600 px-[1em] py-[0.5em] text-center text-green-600 ${isImage ? "my-[1.5em]" : "my-auto"}`}
                        >
                            <p className="text-[2em] font-extrabold tracking-[0.05em]">ชำระแล้ว</p>
                            {view.paidAt && <p>{`เมื่อ ${view.paidAt}`}</p>}
                            <p className="text-[0.9em] font-semibold">ไม่ต้องชำระซ้ำ</p>
                        </div>
                    ) : (
                        <PaymentDetails paymentMethods={paymentMethods} amount={view.payable} isImage={isImage} dormName={workSpace.name} phone={phone}/>
                    )}
                </div>
            </div>

            <p className="mt-[0.5em] whitespace-normal text-center text-[0.8em] text-slate-400">
                หน่วยที่ใช้ × ราคาต่อหน่วย = ยอดเงิน (ปัด 2 ตำแหน่ง) · ยอดรวมปัดลงเป็นจำนวนเต็มบาท
            </p>
        </section>
    );
}

// มีหลายช่องทาง → บอกชัดว่าเลือกจ่ายทางเดียว แต่ละช่องทางอยู่ในกรอบของตัวเองคั่นด้วย "หรือ"
// ป้ายบอกว่ายอดขึ้นเองหรือต้องใส่เอง (docs/fix/billing/invoice-image-print-polish.md ข้อ 2)
function PaymentDetails({paymentMethods, amount, isImage, dormName, phone}: {
    paymentMethods: IResponsePaymentMethod[];
    amount: number;
    isImage: boolean;
    dormName: string;
    phone?: string | null;
}) {
    if (paymentMethods.length === 0) {
        return <PayOwnerBox dormName={dormName} phone={phone} isImage={isImage}/>;
    }
    const hasChoice = paymentMethods.length > 1;
    // ใบพิมพ์ครึ่ง A4 คอลัมน์แคบ — QR 2 อันขนาดเต็มล้นจนช่องทางที่สองถูกตัด จึงย่อ QR
    const qrSize = isImage ? "size-[15em]" : hasChoice ? "size-[6.5em]" : "size-[9.5em]";
    return (
        <>
            <p className="self-start text-[1.1em] font-bold">
                ชำระเงิน{hasChoice && <span className="text-[0.85em] font-normal text-slate-600"> (เลือกทางใดทางหนึ่ง)</span>}
            </p>
            {paymentMethods.map((pm, index) => {
                const qr = resolvePaymentQr(pm, amount);
                const total = formatCurrency(amount);
                const label = pm.type === 'PROMPTPAY_QR'
                    ? `สแกนจ่ายพร้อมเพย์ ยอด ${total} บาท (ยอดขึ้นอัตโนมัติ)`
                    : qr
                        ? `สแกนโอนเข้าบัญชี${pm.bankName ?? ''} ${qr.hasAmount ? `ยอด ${total} บาท` : `กรุณาใส่ยอด ${total} บาท`}`
                        : null;
                return (
                    <div key={pm.id} className="flex w-full flex-col items-center">
                        {index > 0 && (
                            <div className={`flex w-full ${isImage ? "my-[0.35em]" : "my-[0.15em]"} items-center gap-[0.5em] text-[0.85em] text-slate-500`}>
                                <span className="h-px flex-1 bg-slate-300"/>
                                <span>หรือ</span>
                                <span className="h-px flex-1 bg-slate-300"/>
                            </div>
                        )}
                        <div
                            data-testid="tenant-payment-option"
                            className={`flex w-full flex-col items-center gap-[0.15em] ${hasChoice ? `rounded-[0.5em] border border-slate-300 ${isImage ? "p-[0.5em]" : "p-[0.3em]"}` : ""}`}
                        >
                            {qr && (
                                <QRCodeSVG value={qr.value} size={256} level="M" className={qrSize}/>
                            )}
                            {label && (
                                <p data-testid="tenant-payment-label" className="whitespace-normal text-center text-[0.92em] font-semibold text-slate-700">
                                    {label}
                                </p>
                            )}
                            {pm.type === 'PROMPTPAY_QR' ? (
                                pm.promptPayId && <p className="text-center font-mono text-[0.85em] text-slate-600">{`พร้อมเพย์ ${pm.promptPayId}`}</p>
                            ) : (
                                <div className="w-full text-center text-[0.92em] leading-[1.35] text-slate-600">
                                    {!qr && <p className="font-bold">โอนผ่านธนาคาร</p>}
                                    {pm.bankName && <p>{pm.bankName}</p>}
                                    {pm.accountNumber && <p className="font-mono text-[0.92em]">{pm.accountNumber}</p>}
                                    {pm.accountName && <p>{pm.accountName}</p>}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </>
    );
}

// K9-2 — ไม่มีช่องทางชำระเงินที่เปิดใช้: ให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง ไม่มี QR และห้ามมีคำเรื่องตั้งค่าช่องทาง (ผู้เช่าเห็น)
// เบอร์ใช้ค่าเดียวกับหัวใบ (phone || mobile) — ไม่มีเบอร์ก็ไม่แสดงบรรทัดเบอร์ ดู docs/keen/k9-onboarding-skip-payment-plan.md
// รูปแชร์: ทุกบรรทัด no-wrap และตัดบรรทัดชื่อ/เบอร์ด้วยโค้ด (imageTextLines) — ถ้าให้ browser ตัดเอง บรรทัดที่สองล้นกรอบในรูป
// ใบพิมพ์: เหมือนเดิม (window.print จัดหน้าจาก DOM จริง ไม่มีขนาดที่ถูกแช่)
function PayOwnerBox({dormName, phone, isImage}: { dormName: string; phone?: string | null; isImage: boolean }) {
    const title = t(MessageKeyMap.content.paymentSetupPayOwnerTitle);
    const phoneText = phone ? t(MessageKeyMap.content.paymentSetupPayOwnerPhone, {phone, interpolation: {escapeValue: false}}) : null;

    if (isImage) {
        return (
            <div
                data-testid="tenant-pay-owner-box"
                className="flex w-full flex-col items-center gap-[0.2em] rounded-[0.5em] border border-slate-300 p-[0.8em] text-center"
            >
                <p className="whitespace-nowrap text-[1.1em] font-bold">{title}</p>
                {imageTextLines(dormName).map((line, index) => (
                    <p key={`name-${index}`} data-testid="tenant-pay-owner-name-line" className="whitespace-nowrap text-slate-700">{line}</p>
                ))}
                {phoneText && imageTextLines(phoneText).map((line, index) => (
                    <p key={`phone-${index}`} className="whitespace-nowrap text-slate-700">{line}</p>
                ))}
            </div>
        );
    }

    return (
        <div
            data-testid="tenant-pay-owner-box"
            className="my-auto flex w-full flex-col items-center gap-[0.2em] whitespace-normal rounded-[0.5em] border border-slate-300 p-[0.6em] text-center"
        >
            <p className="text-[1.1em] font-bold">{title}</p>
            <p className="text-slate-700">{dormName}</p>
            {phoneText && <p className="text-slate-700">{phoneText}</p>}
        </div>
    );
}
