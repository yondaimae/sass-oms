'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput} from "@/server/catalog/applications/dto/product.dto";
import {PackTypeCreateSchema} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeProps} from "@/server/catalog/domain/entities/packType.entity";

// B3 — เพิ่มแพ็ก · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const packTypeCreateAction = async (command: ClientInput<typeof PackTypeCreateSchema>) => {
    return withTrace(
        async (traceId): Promise<PackTypeProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'add_pack_type');
            const newCommand = await PackTypeCreateSchema.parseAsync({...command, workSpaceId});
            const {packTypeCreateUseCase} = catalogContainer();
            const result = await packTypeCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/pack-types");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
