import {IPackTypeRepository} from "@/server/catalog/domain/repositories/packType.repository";

// B3 — onboarding (hasPackType): มีแพ็กที่เปิดอยู่และไม่ถูกลบอย่างน้อย 1 แบบหรือไม่ — อ่านสดเสมอ
export type PackTypeHasActiveCheckCommand = string; // workSpaceId

export class PackTypeHasActiveCheckOrchestrator {
    constructor(private readonly repository: IPackTypeRepository) {
    }

    async execute(workSpaceId: PackTypeHasActiveCheckCommand): Promise<boolean> {
        return (await this.repository.countActive(workSpaceId)) > 0;
    }
}
