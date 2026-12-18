import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {WorkSpaceIdCommand} from "@/server/tenant/applications/dto/workSpace.dto";
import {WorkSpaceEntity} from "@/server/tenant/domain/entities/workSpace.entity";
import {WorkSpaceNotFoundError, WorkSpaceSetupCompleteError} from "@/server/tenant/domain/errors/workSpace.error";

export class WorkSpaceSetupCompleteOrchestrator {
    constructor(private readonly workSpaceRepository: IWorkSpaceRepository) {
    }

    async execute(workSpaceId: WorkSpaceIdCommand): Promise<WorkSpaceEntity> {
        const workSpace = await this.workSpaceRepository.findById(workSpaceId);
        if (!workSpace) {
            throw new WorkSpaceNotFoundError();
        }

        workSpace.completeSetup();

        const updated = await this.workSpaceRepository.update(workSpace);
        if (!updated) {
            throw new WorkSpaceSetupCompleteError();
        }

        return updated;
    }
}
