import {BillingCycleEventProps, InvoiceItemReviseMetadata} from "@/server/billing/domain/entities/billingCycleEvent.entity";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";

export const ACTION_LABEL_MAP: Record<string, string> = {
    GENERATE: "สร้างรอบบิล",
    PUBLISH: "เผยแพร่ใบแจ้งหนี้",
    MARK_PAID: "ปิดรอบบิล (ชำระครบ)",
    DELETE: "ลบรอบบิล",
    INVOICE_BATCH_CREATE: "สร้างใบแจ้งหนี้ (batch)",
    INVOICE_MARK_PAID: "ทำเครื่องหมายว่าชำระแล้ว",
    INVOICE_PUBLISH: "เผยแพร่ใบแจ้งหนี้ (รายบิล)",
    INVOICE_CANCEL: "ยกเลิกใบแจ้งหนี้",
    INVOICE_REGENERATE: "สร้างใบแจ้งหนี้ใหม่",
    INVOICE_ITEM_REVISE: "แก้ไขรายการในใบแจ้งหนี้",
};

export function formatEventDateTime(date: Date | string): string {
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, "0");
    const minutes = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${minutes}`;
}

// สรุป metadata ของ INVOICE_ITEM_REVISE ให้อ่านง่าย (นับจำนวน+เหตุผล ไม่ใช่ before/after diff)
export function formatReviseSummary(metadata: InvoiceItemReviseMetadata): string {
    const parts: string[] = [];
    if (metadata.updatedCount > 0) parts.push(`แก้ไข ${metadata.updatedCount} รายการ`);
    if (metadata.deletedCount > 0) parts.push(`ลบ ${metadata.deletedCount} รายการ`);
    if (metadata.createdCount > 0) parts.push(`เพิ่ม ${metadata.createdCount} รายการ`);
    const summary = parts.join(", ");
    return metadata.reason ? `${summary} — เหตุผล: ${metadata.reason}` : summary;
}

export function csvEscape(value: string): string {
    if (/[",\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}

// ดาวน์โหลด timeline เป็นไฟล์ CSV ฝั่ง client ล้วนๆ (ไม่มี server action แยก — ข้อมูลอยู่ใน state อยู่แล้ว)
export function exportEventsToCsv(events: BillingCycleEventProps[], cycle: IResponseBillingCycle | null): void {
    const header = ["เวลา", "การกระทำ", "ห้อง", "ผู้ดำเนินการ", "รายละเอียด"];
    const rows = events.map((event) => [
        formatEventDateTime(event.createdAt),
        ACTION_LABEL_MAP[event.action] ?? event.action,
        event.roomNumber ?? "-",
        event.actorName ?? "ระบบ",
        event.action === "INVOICE_ITEM_REVISE" && event.metadata
            ? formatReviseSummary(event.metadata as unknown as InvoiceItemReviseMetadata)
            : "-",
    ]);
    const csvContent = [header, ...rows]
        .map((row) => row.map((cell) => csvEscape(String(cell))).join(","))
        .join("\n");
    // เติม UTF-8 BOM กันภาษาไทยเพี้ยนตอนเปิดด้วย Excel
    const blob = new Blob(["﻿" + csvContent], {type: "text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const label = cycle ? `${cycle.cycleMonth}-${cycle.cycleYear}` : "report";
    link.href = url;
    link.download = `billing-cycle-history-${label}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

// Export PDF ใช้ browser print dialog (window.print) แทนการเพิ่ม dependency ใหม่ (jsPDF ฯลฯ) — CSS
// @media print ใน page.tsx ซ่อน sidebar/topbar/ปุ่มทั้งหมด เหลือแค่เนื้อหารายงาน ผู้ใช้เลือก "Save as PDF" จาก
// print dialog ของเบราว์เซอร์เอง
export function exportReportToPdf(): void {
    window.print();
}
