'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {storageContainer} from "@/server/storage/di/storage.container";
import {storageUploadSchema, StorageUploadCommand} from "@/server/storage/applications/dto/storage.dto";
import {resolveUploadPermission} from "@/server/storage/domain/services/storageScope.service";

export const storageUploadAction = async (command: StorageUploadCommand) => {
    return withTrace(
        async (traceId) => {
            // permission ต่อ folder (สมาชิกไม่ได้แตะไฟล์ของทุก feature ได้) — folder ที่ไม่รู้จัก throw ก่อน authorize ดู
            // docs/fix/storage/storage-action-permission.md
            const requiredPermission = resolveUploadPermission(command.bucket, command.folder);
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, requiredPermission);
            const newCommand = await storageUploadSchema.parseAsync({...command, workSpaceId, actorId});
            const {storageUploadUseCase} = storageContainer();
            return await storageUploadUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
