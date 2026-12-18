import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import type {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {bahtText} from "@/server/tenant/domain/services/planReceipt.service";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {formatThaiDate} from "./thaiDate";

interface PlanReceiptSheetProps {
    receipt: PlanReceipt;
    // เลขใบที่ใบนี้ออกแทน (reissue) — null = ไม่ได้แทนใบไหน
    replacedReceiptNo: string | null;
}

const KIND_LABEL: Record<PlanReceipt['kind'], string> = {
    NEW: MessageKeyMap.content.orderKindNew,
    RENEWAL: MessageKeyMap.content.orderKindRenewal,
    UPGRADE: MessageKeyMap.content.orderKindUpgrade,
};

// ใบเสร็จรับเงินค่าแผน 1 หน้า A4 — render จาก snapshot ในใบเท่านั้น (ไม่อ่านข้อมูลผู้ขาย/หอ/แผนปัจจุบัน) ใช้ทั้งฝั่ง owner และแอดมิน
// ห้ามคำว่า บริษัท / ใบกำกับภาษี / ภาษี / VAT (ผู้ขายไม่ได้จดทะเบียนบริษัทและไม่ได้จด VAT) docs/feature/tenant/plan-purchase-receipt.md
export function PlanReceiptSheet({receipt, replacedReceiptNo}: PlanReceiptSheetProps) {
    const {seller, buyer} = receipt;
    const isVoid = receipt.voidedAt !== null;

    return (
        <article
            className="relative mx-auto w-full max-w-[210mm] bg-white p-6 text-sm text-neutral-900 shadow-sm sm:p-10 print:max-w-none print:p-0 print:shadow-none"
            data-testid="receipt-sheet"
        >
            {isVoid && (
                <div className="mb-4 rounded-md border-2 border-red-600 p-3 text-red-700" data-testid="receipt-void">
                    <p className="text-lg font-bold tracking-widest">{t(MessageKeyMap.content.receiptVoid)}</p>
                    <p>{t(MessageKeyMap.content.receiptVoidReason, {date: formatThaiDate(receipt.voidedAt!), reason: receipt.voidReason ?? '-'})}</p>
                </div>
            )}

            <header className="flex flex-col gap-4 border-b border-neutral-300 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-0.5" data-testid="receipt-seller">
                    <p className="text-xl font-bold">{seller.brandName}</p>
                    <p>{seller.legalName}</p>
                    <p className="whitespace-pre-line text-neutral-600">{seller.address}</p>
                    {seller.email && <p className="text-neutral-600">{t(MessageKeyMap.content.receiptEmail)} {seller.email}</p>}
                    {seller.lineId && <p className="text-neutral-600">{t(MessageKeyMap.content.receiptLine)} {seller.lineId}</p>}
                </div>
                <div className="space-y-1 sm:text-right">
                    <h1 className="text-2xl font-bold">{t(MessageKeyMap.content.receiptTitle)}</h1>
                    <p data-testid="receipt-no">{t(MessageKeyMap.content.receiptNo)} <span className="font-semibold">{receipt.receiptNo}</span></p>
                    <p data-testid="receipt-issued-at">{t(MessageKeyMap.content.receiptIssuedAt)} {formatThaiDate(receipt.issuedAt)}</p>
                    <p data-testid="receipt-order-ref" className="text-neutral-600">{t(MessageKeyMap.content.receiptOrderRef)} {receipt.orderNo}</p>
                    {replacedReceiptNo && (
                        <p data-testid="receipt-replaces" className="text-neutral-600">{t(MessageKeyMap.content.receiptReplaces, {value: replacedReceiptNo})}</p>
                    )}
                </div>
            </header>

            <section className="border-b border-neutral-300 py-4" data-testid="receipt-buyer">
                <p className="text-xs text-neutral-500">{t(MessageKeyMap.content.receiptBuyer)}</p>
                <p className="font-medium">{t(MessageKeyMap.content.receiptDorm)} {buyer.dormName}</p>
                <p>{t(MessageKeyMap.content.receiptOwner)} {buyer.ownerName}</p>
            </section>

            <table className="my-4 w-full border-collapse">
                <thead>
                <tr className="border-b border-neutral-300 text-left text-xs text-neutral-500">
                    <th className="py-2 font-normal">{t(MessageKeyMap.content.receiptItem)}</th>
                    <th className="py-2 text-right font-normal">{t(MessageKeyMap.content.receiptAmount)}</th>
                </tr>
                </thead>
                <tbody>
                <tr className="align-top" data-testid="receipt-item">
                    <td className="py-2 pr-4">
                        <p>{t(KIND_LABEL[receipt.kind], {value: receipt.planName})}</p>
                        <p className="text-xs text-neutral-600">
                            {t(MessageKeyMap.content.orderPeriodRange, {start: formatThaiDate(receipt.periodStart), end: formatThaiDate(receipt.periodEnd)})}
                            {' '}({t(MessageKeyMap.content.orderPeriod, {value: receipt.billingPeriodDays})})
                        </p>
                    </td>
                    <td className="py-2 text-right">{formatCurrency(receipt.listPrice)}</td>
                </tr>
                {receipt.creditAmount > 0 && (
                    <tr data-testid="receipt-credit">
                        <td className="py-1 pr-4 text-neutral-600">{t(MessageKeyMap.content.receiptCredit)}</td>
                        <td className="py-1 text-right">-{formatCurrency(receipt.creditAmount)}</td>
                    </tr>
                )}
                </tbody>
                <tfoot>
                <tr className="border-t border-neutral-900">
                    <td className="pt-2 font-semibold">
                        {t(MessageKeyMap.content.receiptTotal)}
                        <p className="text-xs font-normal text-neutral-600" data-testid="receipt-total-text">({bahtText(receipt.amount)})</p>
                    </td>
                    <td className="pt-2 text-right text-lg font-bold" data-testid="receipt-total">{formatCurrency(receipt.amount)}</td>
                </tr>
                </tfoot>
            </table>

            <section className="grid grid-cols-2 gap-1 border-t border-neutral-300 pt-4" data-testid="receipt-payment">
                <p className="col-span-2 text-xs text-neutral-500">{t(MessageKeyMap.content.receiptPayment)}</p>
                <p className="text-neutral-600">{t(MessageKeyMap.content.receiptPaymentMethod)}</p>
                <p className="text-right">{t(MessageKeyMap.content.receiptPaymentBankTransfer)}</p>
                {receipt.slipSubmittedAt && (
                    <>
                        <p className="text-neutral-600">{t(MessageKeyMap.content.receiptSlipAt)}</p>
                        <p className="text-right">{formatThaiDate(receipt.slipSubmittedAt)}</p>
                    </>
                )}
                <p className="text-neutral-600">{t(MessageKeyMap.content.receiptPaidAt)}</p>
                <p className="text-right">{formatThaiDate(receipt.paidAt)}</p>
            </section>
        </article>
    );
}
