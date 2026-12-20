'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {DeleteIdSchema} from "@/server/share/zod/schema";

// B3 — ลบสูตร (soft delete) · workSpaceId จาก context เสมอ
export const presetDeleteAction = async (id: string) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'delete_preset');
            const validatedId = await DeleteIdSchema.parseAsync(id);
            const {presetDeleteUseCase} = catalogContainer();
            const result = await presetDeleteUseCase.handle({id: validatedId, workSpaceId}, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/presets");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
