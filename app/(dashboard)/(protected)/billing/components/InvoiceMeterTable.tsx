import {Droplets, Zap} from "lucide-react";
import {formatUnitPrice} from "@/server/share/libs/money";
import {formatCurrency, formatReading} from "./billing.types";
import {TenantInvoiceMeterRow} from "./tenantInvoiceView";

const METER_TYPE: Record<TenantInvoiceMeterRow['type'], { label: string; icon: typeof Zap }> = {
    WATER: {label: 'น้ำประปา', icon: Droplets},
    ELECTRIC: {label: 'ไฟฟ้า', icon: Zap},
};

interface InvoiceMeterTableProps {
    rows: TenantInvoiceMeterRow[];
    // ใบแจ้งหนี้ผู้เช่าโชว์ราคา/หน่วยให้ หน่วย × ราคา = ยอดเงิน ตรวจได้เอง — รายงานไม่โชว์ (docs/feature/billing/tenant-print-invoice.md)
    showUnitPrice?: boolean;
    tableClassName?: string;
    headClassName?: string;
    cellClassName?: string;
    rowTestIdPrefix?: string;
}

// ตารางมิเตอร์ที่ใช้ร่วมระหว่างรายงานกับใบแจ้งหนี้ผู้เช่า — แต่ละที่ส่ง class ของตัวเองเข้ามา (รายงานใช้ Tailwind
// ตามธีม, ใบผู้เช่าใช้ขนาด em ให้ย่อขยายตามกระดาษ/รูป)
export function InvoiceMeterTable({rows, showUnitPrice = false, tableClassName, headClassName, cellClassName, rowTestIdPrefix}: InvoiceMeterTableProps) {
    const headers = ['ครั้งก่อน', 'ปัจจุบัน', 'หน่วย', ...(showUnitPrice ? ['ราคา/หน่วย'] : []), 'ยอดเงิน'];
    return (
        <table className={tableClassName}>
            <thead>
                <tr>
                    <th className={`text-left ${headClassName ?? ''}`}>มิเตอร์</th>
                    {headers.map((header) => (
                        <th key={header} className={`text-right ${headClassName ?? ''}`}>{header}</th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, index) => {
                    const {label, icon: Icon} = METER_TYPE[row.type];
                    const cell = `text-right tabular-nums ${cellClassName ?? ''}`;
                    return (
                        <tr key={`${row.type}-${index}`} data-testid={rowTestIdPrefix ? `${rowTestIdPrefix}-${row.type}` : undefined}>
                            <td className={cellClassName}>
                                <span className="inline-flex items-center gap-[0.3em]">
                                    <Icon className="size-[1em] shrink-0"/>
                                    <span>{label}</span>
                                </span>
                            </td>
                            <td className={cell}>{formatReading(row.previous)}</td>
                            <td className={cell}>{formatReading(row.current)}</td>
                            <td className={cell}>{formatReading(row.units)}</td>
                            {showUnitPrice && <td className={cell}>{formatUnitPrice(row.unitPrice)}</td>}
                            <td className={`${cell} font-semibold`}>{formatCurrency(row.amount)}</td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
