// B4 — guard ของการล้างออเดอร์ที่ e2e สร้าง (hard delete) — docs/feature/bakery/B4-order-entry.md "ฐานที่ใช้รันเทสต์"
// int/e2e รันกับ Supabase cloud ตัวเดียวกับร้าน (เจ้าของตัดสิน 20 ธ.ค. 2569) จึงต้องแน่ใจว่าแตะเฉพาะ workspace ของบัญชี E2E
// pure function ล้วน (ไม่มี Prisma) เพื่อ unit test — ไม่ผ่านข้อใด = โยน error และไม่ลบอะไรเลย
// ไม่ลบด้วยชื่อลูกค้า "E2E-…" (ชื่อเข้ารหัสอยู่ ค้นไม่ได้) — ลบทั้ง workspace ของบัญชี E2E แทน
import {E2E_MAIN_WORKSPACE_NAME, REAL_SHOP_WORKSPACE_NAME} from "../../prisma/e2eWorkspace.constants";

export const REAL_SHOP_NAME = REAL_SHOP_WORKSPACE_NAME;

export interface OrderCleanupCheck {
    e2eEmail: string | undefined;
    profileFound: boolean; // มี Profile ของ E2E_EMAIL
    // workspace หลักของ E2E_EMAIL (membership เก่าสุดที่ไม่ถูกลบ — เหมือน seed-e2e-workspace / AuthorizeOrchestrator)
    workspace: { id: string; name: string; tenantId: string; deletedAt: Date | null } | null;
    // สมาชิก (membership ที่ไม่ถูกลบ) ของ tenant นั้นที่ไม่ใช่บัญชี E2E — เช่น เจ้าของร้าน · ต้องเป็น 0
    otherMemberCount: number;
}

export function assertOrderCleanupTarget({e2eEmail, profileFound, workspace, otherMemberCount}: OrderCleanupCheck): string {
    if (!e2eEmail) throw new Error('refusing to clean up orders: E2E_EMAIL is not set in .env');
    if (!profileFound) throw new Error(`refusing to clean up orders: no profile for E2E_EMAIL="${e2eEmail}"`);
    if (!workspace || workspace.deletedAt) throw new Error(`refusing to clean up orders: E2E_EMAIL="${e2eEmail}" has no active workspace`);
    if (workspace.name.trim() === REAL_SHOP_NAME) {
        throw new Error(`refusing to clean up orders: workspace ${workspace.id} is the real shop "${REAL_SHOP_NAME}" (ร้านจริง)`);
    }
    // review H1 — allowlist: ลบได้เฉพาะ workspace ชื่อ "E2E Shop" (seed-e2e-workspace ตั้งให้) — ร้านจริงที่เปลี่ยนชื่อ/อีเมลเจ้าของที่ตั้งผิดเป็น E2E_EMAIL ไม่ผ่าน
    if (workspace.name.trim() !== E2E_MAIN_WORKSPACE_NAME) {
        throw new Error(`refusing to clean up orders: workspace ${workspace.id} is not named "${E2E_MAIN_WORKSPACE_NAME}" — run prisma/seed-e2e-workspace.ts for the E2E account`);
    }
    if (otherMemberCount > 0) {
        throw new Error(`refusing to clean up orders: tenant of workspace ${workspace.id} has ${otherMemberCount} other member(s) — not the E2E account's own shop`);
    }
    return workspace.id;
}
