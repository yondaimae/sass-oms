import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto";
import {csvEscape} from "@/app/(dashboard)/(protected)/billing/audit-log/components/auditReport.types";
import {categoryMeta, formatCurrency, monthOptions} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {computeReportLineItems, ReportLineItemState} from "./billingReport.auditTrail";

const CSV_HEADER = ["ห้อง", "สถานะบิล", "หมวดหมู่", "รายการ", "จำนวนเงิน", "สถานะรายการ", "เหตุผล", "ยอดรวมห้อง", "มีสลิป"];

const LINE_ITEM_STATE_LABEL: Record<ReportLineItemState, string> = {
    normal: "ปกติ",
    revised: "แก้ไขแล้ว",
    removed: "ยกเลิก/เลื่อนเก็บเงิน",
};

export interface ReportWorkspaceInfo {
    name: string;
    logoUrl?: string | null;
    address?: string | null;
    phone?: string | null;
    mobile?: string | null;
}

// ใช้ร่วมกันทั้ง CSV header (buildWorkspaceHeaderRows ด้านล่าง) และ PDF letterhead
// (BillingReportLetterhead.tsx) กันข้อความช่วงบิลเพี้ยนไม่ตรงกันระหว่างสองที่
export function buildReportPeriodLabel(cyclePeriod: IResponseBillingCyclePeriod | null): string | null {
    if (!cyclePeriod?.cycleMonth || !cyclePeriod?.cycleYear) return null;
    const monthLabel = monthOptions.find((m) => m.value === cyclePeriod.cycleMonth)?.label ?? cyclePeriod.cycleMonth;
    const statusSuffix = cyclePeriod.status ? ` (สถานะ: ${cyclePeriod.status})` : "";
    return `รายงานบิลประจำเดือน ${monthLabel} ${cyclePeriod.cycleYear}${statusSuffix}`;
}

// หัวเอกสารแบบใบแจ้งหนี้ (ชื่อ/ที่อยู่/โทร หอพัก + ช่วงบิล) — เฉพาะ field ที่มีค่าจริงถึงจะมีแถว ไม่เว้นบรรทัด
// เปล่าให้ field ที่ไม่มีค่า
function buildWorkspaceHeaderRows(workSpace: ReportWorkspaceInfo | null, cyclePeriod: IResponseBillingCyclePeriod | null): string[][] {
    const rows: string[][] = [];
    if (workSpace?.name) rows.push([workSpace.name]);
    if (workSpace?.address) rows.push([`ที่อยู่: ${workSpace.address}`]);
    const contact = workSpace?.phone || workSpace?.mobile;
    if (contact) rows.push([`โทร: ${contact}`]);
    const periodLabel = buildReportPeriodLabel(cyclePeriod);
    if (periodLabel) rows.push([periodLabel]);
    if (rows.length > 0) rows.push([]);
    return rows;
}

// สร้างแถวข้อมูล CSV แบบ pure — 1 แถวต่อ 1 line item ที่ computeReportLineItems() คืนมา (ไม่ใช่ 1 แถวต่อห้อง) ตาม
// scope "all detail" ที่ user ต้องการ — ใช้ helper เดียวกับที่ BillingReportRoomCard ใช้แสดงผลบนจอ เพื่อให้ CSV
// กับสิ่งที่เห็นบนจอตรงกันเป๊ะ (รวม removed items ด้วย ไม่ตัดทิ้งเงียบๆ เหมือนเดิม — ดู
// docs/feature/billing/billing-report-audit-trail.md) เฉพาะห้องที่ออกบิลแล้ว (invoice.id truthy) เท่านั้นที่มี
// แถว ห้องที่ยังไม่ออกบิลไม่ปรากฏใน CSV — ปิดท้ายแต่ละห้องด้วยแถว "ยอดรวมห้องนี้" เป็นเส้นแบ่งกลุ่มระหว่างห้อง
// (ดู docs/feature/billing/billing-report-letterhead.md)
export function buildBillingReportCsvRows(cyclePeriod: IResponseBillingCyclePeriod | null): string[][] {
    const invoicedRooms = (cyclePeriod?.invoice ?? []).filter((inv) => !!inv.id);
    return invoicedRooms.flatMap((inv) => {
        const itemRows = computeReportLineItems(inv.invoiceItems).map(({item, state}) => [
            inv.roomName,
            inv.status ?? "-",
            categoryMeta[item.category].label,
            item.name,
            formatCurrency(item.amount),
            LINE_ITEM_STATE_LABEL[state],
            item.reason ?? "",
            formatCurrency(inv.grandTotal),
            "", // "มีสลิป" เป็น fact ระดับห้อง ไม่ใช่ระดับ item — ปล่อยว่างไว้ที่นี่ ใส่ที่แถว subtotal แทน
        ]);
        const subtotalRow = [
            inv.roomName, inv.status ?? "-", "", "ยอดรวมห้องนี้", "", "", "",
            formatCurrency(inv.grandTotal), inv.slip ? "มี" : "ไม่มี",
        ];
        return [...itemRows, subtotalRow];
    });
}

// รวม workspace header + column header + data rows แล้ว escape/join เป็น CSV string เดียว (pure, ไม่มี
// BOM/Blob — DOM side-effect อยู่ใน exportInvoiceItemsToCsv ด้านล่างเท่านั้น)
export function buildBillingReportCsvContent(cyclePeriod: IResponseBillingCyclePeriod | null, workSpace: ReportWorkspaceInfo | null = null): string {
    const rows = [...buildWorkspaceHeaderRows(workSpace, cyclePeriod), CSV_HEADER, ...buildBillingReportCsvRows(cyclePeriod)];
    return rows.map((row) => row.map((cell) => csvEscape(String(cell))).join(",")).join("\n");
}

// ดาวน์โหลดรายงานเป็นไฟล์ CSV ฝั่ง client ล้วนๆ (ไม่มี server action แยก — ข้อมูลอยู่ใน state อยู่แล้ว) — pattern
// เดียวกับ exportEventsToCsv ใน auditReport.types.ts
export function exportInvoiceItemsToCsv(cyclePeriod: IResponseBillingCyclePeriod | null, workSpace: ReportWorkspaceInfo | null = null): void {
    const csvContent = buildBillingReportCsvContent(cyclePeriod, workSpace);
    // เติม UTF-8 BOM กันภาษาไทยเพี้ยนตอนเปิดด้วย Excel
    const blob = new Blob(["﻿" + csvContent], {type: "text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const label = cyclePeriod?.cycleMonth && cyclePeriod?.cycleYear
        ? `${cyclePeriod.cycleMonth}-${cyclePeriod.cycleYear}`
        : "report";
    link.href = url;
    link.download = `billing-report-${label}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

// Export PDF ใช้ browser print dialog (window.print) แทนการเพิ่ม dependency ใหม่ (jsPDF ฯลฯ) — CSS @media print
// ใน page.tsx ซ่อน sidebar/topbar/ปุ่มทั้งหมด เหลือแค่เนื้อหารายงาน
export function exportReportToPdf(): void {
    window.print();
}
