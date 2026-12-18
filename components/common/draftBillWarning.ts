import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {invoiceDraftExistsAction} from "@/server/billing/infrastructure/actions/invoiceDraftExists.action";

// เรียกหลังบันทึก/ลบค่าตั้งที่มีผลกับบิล (ค่าส่วนกลาง, ค่าเช่าห้อง, adjustment, room subscription, special charge) สำเร็จ —
// บิลร่างเก็บยอดเป็น snapshot ไม่เปลี่ยนตาม ถ้าเจ้าของเผยแพร่บิลร่างค้างค่าเก่า ผู้เช่าได้ยอดผิด
// ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule I — เช็คไม่สำเร็จก็เงียบไว้ (การบันทึกสำเร็จไปแล้ว)
export async function warnIfDraftBill(): Promise<void> {
    try {
        const hasDraft = await invoiceDraftExistsAction();
        if (hasDraft === true) {
            toast.warning(t(MessageKeyMap.content.draftBillStaleWarning), {duration: 10000});
        }
    } catch {
        // ignore
    }
}
