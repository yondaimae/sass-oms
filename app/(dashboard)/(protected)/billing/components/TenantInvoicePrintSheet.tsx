'use client'

import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {TenantInvoice, TenantInvoiceWorkSpace} from "./TenantInvoice";
import {TenantInvoiceView} from "./tenantInvoiceView";

// รายการเกินนี้ไม่พอครึ่ง A4 — ให้ใบนั้นได้ทั้งหน้า ไม่ตัดกลางใบ (Rule F)
export const MAX_ITEMS_PER_HALF_PAGE = 10;

interface TenantInvoicePrintSheetProps {
    invoices: TenantInvoiceView[];
    workSpace: TenantInvoiceWorkSpace;
    paymentMethods: IResponsePaymentMethod[];
}

// ใบที่ใหญ่เกินครึ่งหน้าอยู่หน้าเดียวโดดๆ ใบอื่นจับคู่ตามลำดับ
function paginate(invoices: TenantInvoiceView[]): TenantInvoiceView[][] {
    const pages: TenantInvoiceView[][] = [];
    let pending: TenantInvoiceView | null = null;
    for (const invoice of invoices) {
        if (invoice.items.length > MAX_ITEMS_PER_HALF_PAGE) {
            if (pending) pages.push([pending]);
            pending = null;
            pages.push([invoice]);
        } else if (pending) {
            pages.push([pending, invoice]);
            pending = null;
        } else {
            pending = invoice;
        }
    }
    if (pending) pages.push([pending]);
    return pages;
}

// A5 × 2 ต่อ A4 แนวตั้ง มีเส้นประให้ตัด — โชว์เฉพาะตอนพิมพ์ (@page A4 portrait อยู่ที่ BillingPageClient)
// ดู docs/feature/billing/tenant-print-invoice.md
export function TenantInvoicePrintSheet({invoices, workSpace, paymentMethods}: TenantInvoicePrintSheetProps) {
    return (
        <div data-testid="tenant-print-sheet" className="hidden print:block print:bg-white">
            {paginate(invoices).map((page) => {
                const isFullPage = page.length === 1 && page[0].items.length > MAX_ITEMS_PER_HALF_PAGE;
                return (
                    <div
                        key={page.map((invoice) => invoice.invoiceId).join('|')}
                        data-testid="tenant-print-page"
                        className="h-[297mm] w-[210mm] overflow-hidden text-[8.5pt] break-after-page last:break-after-auto"
                    >
                        {page.map((invoice, index) => (
                            <div key={invoice.invoiceId}>
                                {index > 0 && (
                                    <div data-testid="tenant-cut-line" className="relative h-0 border-t border-dashed border-slate-400">
                                        <span className="absolute -top-[2.6mm] left-[6mm] bg-white px-[2mm] text-[8pt] text-slate-500">✂ ตัดตามเส้น</span>
                                    </div>
                                )}
                                <div className={`overflow-hidden px-[10mm] pt-[8mm] pb-[6mm] break-inside-avoid ${isFullPage ? "h-[297mm]" : "h-[148.5mm]"}`}>
                                    <TenantInvoice view={invoice} workSpace={workSpace} paymentMethods={paymentMethods} variant="print"/>
                                </div>
                            </div>
                        ))}
                    </div>
                );
            })}
        </div>
    );
}
