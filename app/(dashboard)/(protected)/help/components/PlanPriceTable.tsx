import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"
import {TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository"

const limit = (value: number | null) => value === null ? "ไม่จำกัด" : value.toLocaleString("th-TH")

// ตารางแผนในหน้าช่วยเหลือ — ราคา/โควตามาจาก DB เสมอ (ไม่มีตัวเลขสำรอง) ดู docs/feature/tenant/plan-price-charm-2026-11.md D2
export function PlanPriceTable({plans}: { plans: TenantPlanSummary[] | null }) {
    if (!plans || plans.length === 0) {
        return <p className="text-muted-foreground">ดูราคาล่าสุดที่หน้าแผนการใช้งาน (/settings/plan)</p>
    }
    // ทุกแผนรอบเดียวกัน (ตอนนี้ 30 วัน) แสดงรอบที่หัวตาราง — รายปี (APP-02) มาแล้วค่อยแยกแสดงต่อแถว
    const periods = new Set(plans.map((plan) => plan.billingPeriodDays))
    const planHeader = periods.size === 1 ? `แผน (${plans[0].billingPeriodDays} วัน)` : "แผน"
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>{planHeader}</TableHead>
                    <TableHead>ราคา</TableHead>
                    <TableHead>ห้อง</TableHead>
                    <TableHead>หอพัก</TableHead>
                    <TableHead>ผู้ใช้ (รวมทุกหอ)</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {plans.map((plan) => (
                    <TableRow key={plan.id}>
                        <TableCell>{plan.name}</TableCell>
                        <TableCell className="text-muted-foreground">{plan.price.toLocaleString("th-TH")} บาท</TableCell>
                        <TableCell className="text-muted-foreground">{limit(plan.limits.rooms)}</TableCell>
                        <TableCell className="text-muted-foreground">{limit(plan.limits.workspaces)}</TableCell>
                        <TableCell className="text-muted-foreground">{limit(plan.limits.users)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    )
}
