'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput} from "@/server/catalog/applications/dto/product.dto";
import {PackTypeMoveSchema} from "@/server/catalog/applications/dto/packType.dto";

// B3 — เลื่อนลำดับแพ็ก · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const packTypeMoveAction = async (command: ClientInput<typeof PackTypeMoveSchema>) => {
    return withTrace(
        async (traceId): Promise<{ id: string; changed: number } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_pack_type');
            const newCommand = await PackTypeMoveSchema.parseAsync({...command, workSpaceId});
            const {packTypeMoveUseCase} = catalogContainer();
            const result = await packTypeMoveUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/pack-types");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
