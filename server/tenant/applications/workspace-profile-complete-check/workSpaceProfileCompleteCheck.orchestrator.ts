import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";

// เกณฑ์ "ตั้งค่าข้อมูลหอพักครบ" คือ workspace name เปลี่ยนจากชื่อ placeholder ตอน signup แล้ว
// (server/auth/applications/sigup-email/signupEmail.orchestrator.ts สร้าง workspace ด้วยชื่อนี้เสมอ) —
// ฟิลด์อื่น (address/mobile/phone/logo) เป็น optional ตาม WorkSpaceProfileUpdateSchema จึงไม่ใช้ตัดสิน
const DEFAULT_WORKSPACE_NAME = "Default";

export class WorkSpaceProfileCompleteCheckOrchestrator {
    constructor(private readonly workSpaceRepository: IWorkSpaceRepository) {
    }

    async execute(workSpaceId: string): Promise<boolean> {
        const workSpace = await this.workSpaceRepository.findById(workSpaceId);
        if (!workSpace) return false;
        return workSpace.name !== DEFAULT_WORKSPACE_NAME;
    }
}
