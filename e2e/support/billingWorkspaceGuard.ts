// workspace เฉพาะของ billing E2E — สร้างโดย prisma/seed-e2e-workspace.ts และถูก reset (hard delete) ก่อนรันทุกครั้ง
// ดู docs/fix/e2e/b7-billing-e2e.md
import {E2E_BILLING_WORKSPACE_NAME} from "../../prisma/e2eWorkspace.constants";

export {E2E_BILLING_WORKSPACE_NAME};

interface ResettableCheck {
    workspace: { id: string; name: string; tenantId: string; deletedAt: Date | null } | null;
    isMember: boolean; // บัญชี E2E_EMAIL เป็นสมาชิก (membership ที่ไม่ถูกลบ) ของ workspace นี้
    mainTenantId: string; // tenant ของ workspace หลักที่ E2E อื่นใช้
}

// ตรวจก่อนลบทุกครั้ง — ไม่ครบข้อใดข้อหนึ่ง = โยน error และไม่ลบอะไรเลย
export function assertResettableBillingWorkspace({workspace, isMember, mainTenantId}: ResettableCheck): void {
    if (!workspace || workspace.deletedAt) {
        throw new Error(
            `ไม่พบ workspace "${E2E_BILLING_WORKSPACE_NAME}" — รัน \`pnpm exec tsx prisma/seed-e2e-workspace.ts\` แล้ว restart \`pnpm dev\``,
        );
    }
    if (workspace.name !== E2E_BILLING_WORKSPACE_NAME) {
        throw new Error(`refusing to reset workspace ${workspace.id}: name is not "${E2E_BILLING_WORKSPACE_NAME}"`);
    }
    if (!isMember) {
        throw new Error(`refusing to reset workspace ${workspace.id}: E2E_EMAIL is not a member`);
    }
    if (workspace.tenantId !== mainTenantId) {
        throw new Error(`refusing to reset workspace ${workspace.id}: not in the E2E account's tenant`);
    }
}
