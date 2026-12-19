import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {IProfileRepository} from "@/server/auth/domain/contracts/profile.repository";
import {IMemberShipRepository} from "@/server/auth/domain/contracts/memberShip.repository";
import {ITenantExpiryRepository} from "@/server/auth/domain/contracts/tenantExpiry.repository";
import {IWorkSpaceRepository} from "@/server/auth/domain/contracts/workSpace.repository";
import {MemberShipNotFound, NotSignedInError, PermissionDeniedError, TenantExpiredError} from "@/server/auth/domain/errors/auth.error";

// permission ทุกตัวในระบบตั้งชื่อตาม convention view_*/add_*/change_*/delete_* เสมอ (verb ที่ไม่ตรง CRUD เช่น
// generate/publish ก็ map ลง 4 คำนี้แบบ pragmatic ไว้แล้วทั้งหมด — ดู CLAUDE.md ส่วน Dynamic Menu) เฉพาะ
// add_/change_/delete_ เท่านั้นที่เป็น mutation ที่ต้องเช็ค app-wide EXPIRED gate ด้วย (view_* เป็น read
// ปล่อยผ่านเสมอ)
const TENANT_GATED_PERMISSION_PATTERN = /^(add_|change_|delete_)/;

// K13 — การลดการใช้งานให้กลับเข้าโควตาต้องทำได้เสมอแม้ tenant หมดอายุ ไม่งั้นซื้อแผนที่พอดีไม่ได้ (เช่น trial ผู้ใช้ไม่จำกัดที่หมดอายุแล้ว
// ซื้อแผนเล็กได้อย่างเดียวคือลดผู้ใช้/หอก่อน — S2a ลบ delete_room ออกพร้อมโควตาห้อง) — ข้ามแค่ expired check: RBAC (hasPermission) ยังบังคับ และ guard ของแต่ละ action
// (เช่น ลบหอที่ active อยู่ไม่ได้) ยังทำงานตามเดิม — ดู docs/fix/tenant/k13-renew-over-quota.md
const EXPIRED_ALLOWED_REDUCTIONS: readonly string[] = ['delete_workspace', 'delete_user'];

export class AuthorizeOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly profileRepository: IProfileRepository,
        private readonly memberShipRepository: IMemberShipRepository,
        private readonly tenantExpiryRepository: ITenantExpiryRepository,
        // resolve tenant ของ workspace ที่ active สำหรับ request context (phase 2)
        private readonly workSpaceRepository: IWorkSpaceRepository,
    ) {
    }

    async execute(requiredPermission?: string, activeWorkspaceId?: string) {
        const user = await this.authRepository.getUser();
        if (!user) {
            throw new NotSignedInError();
        }
        const profile = await this.profileRepository.findById(user.id);
        if (!profile) {
            throw new Error('Profile not found');
        }
        // activeWorkspaceId มาจาก cookie ที่ workspace switcher ตั้งไว้ — ถ้ามีและยังเป็นสมาชิกอยู่จริงใช้
        // ตัวนี้ก่อนเสมอ ไม่งั้น fallback ไป findFirst เหมือนพฤติกรรมเดิมทุกประการ (ไม่มีทาง "ล็อกตัวเองออก"
        // จาก cookie ที่ค้าง/เพี้ยน/ชี้ไป workspace ที่ถูกลบสมาชิก/ลบ workspace ไปแล้ว)
        const activeMemberShip = activeWorkspaceId
            ? await this.memberShipRepository.findByProfileAndWorkspace(profile.id, activeWorkspaceId)
            : null;
        const memberShip = activeMemberShip ?? await this.memberShipRepository.findFirst(profile.id);
        if (!memberShip) {
            throw new MemberShipNotFound();
        }
        if (requiredPermission) {
            const allowed = await this.memberShipRepository.hasPermission(memberShip.roleId, requiredPermission);
            if (!allowed) {
                throw new PermissionDeniedError();
            }
            // app-wide EXPIRED gate — เช็คเฉพาะ mutation ที่ผูกกับ Feature (featureKey ไม่ null) เท่านั้น เพื่อไม่
            // ให้ tenant ที่หมดอายุแล้ว lockout ตัวเองจาก read/self-service action (เช่น purchase_plan,
            // change_profile) ดู docs/feature/tenant/app-wide-expired-gating.md
            if (TENANT_GATED_PERMISSION_PATTERN.test(requiredPermission) && !EXPIRED_ALLOWED_REDUCTIONS.includes(requiredPermission)) {
                const featureKey = await this.memberShipRepository.findPermissionFeatureKey(requiredPermission);
                if (featureKey !== null) {
                    const {expired} = await this.tenantExpiryRepository.checkExpired(memberShip.workspaceId);
                    if (expired) {
                        throw new TenantExpiredError();
                    }
                }
            }
        }
        // tenantId เข้า request context — action ส่งต่อใน command ตรงๆ (orchestrator ห้ามอ่านจาก ALS) ดู
        // docs/fix/architecture/phase2-tenant-context-rooms-users.md
        const tenantId = await this.workSpaceRepository.findTenantIdByWorkSpaceId(memberShip.workspaceId);
        if (!tenantId) {
            throw new MemberShipNotFound();
        }
        return {id: user.id, workSpaceId: memberShip.workspaceId, roleId: memberShip.roleId, tenantId};
    }
}
