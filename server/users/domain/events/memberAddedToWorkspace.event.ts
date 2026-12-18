import {DomainEvent} from "@/server/share/events/domain/domainEvent";

export const MEMBER_ADDED_TO_WORKSPACE_EVENT = 'users.member.addedToWorkspace';

// คนที่มีบัญชีอยู่แล้วถูกเพิ่มเข้า workspace (จาก tenant อื่น หรือ re-add ภายใน tenant เดิม) — notification ส่งอีเมลแจ้งเขา
// (คนใหม่ได้อีเมลตั้งรหัสผ่านแทน ไม่ publish event นี้) ดู docs/fix/users/add-member-from-other-tenant.md
export class MemberAddedToWorkspaceEvent extends DomainEvent {
    readonly eventName = MEMBER_ADDED_TO_WORKSPACE_EVENT;

    constructor(
        readonly profileId: string,
        readonly workSpaceId: string,
        readonly roleId: string,
        readonly addedByProfileId: string | null,
    ) {
        super();
    }
}
