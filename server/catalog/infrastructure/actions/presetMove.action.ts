'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput} from "@/server/catalog/applications/dto/product.dto";
import {PresetMoveSchema} from "@/server/catalog/applications/dto/preset.dto";

// B3 — เลื่อนลำดับสูตร · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const presetMoveAction = async (command: ClientInput<typeof PresetMoveSchema>) => {
    return withTrace(
        async (traceId): Promise<{ id: string; changed: number } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_preset');
            const newCommand = await PresetMoveSchema.parseAsync({...command, workSpaceId});
            const {presetMoveUseCase} = catalogContainer();
            const result = await presetMoveUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/presets");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
