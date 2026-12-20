'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput} from "@/server/catalog/applications/dto/product.dto";
import {PresetUpdateSchema} from "@/server/catalog/applications/dto/preset.dto";
import {PresetProps} from "@/server/catalog/domain/entities/preset.entity";

// B3 — แก้สูตร (แทนรายการทั้งชุด) / เปิด-ปิด · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const presetUpdateAction = async (command: ClientInput<typeof PresetUpdateSchema>) => {
    return withTrace(
        async (traceId): Promise<PresetProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_preset');
            const newCommand = await PresetUpdateSchema.parseAsync({...command, workSpaceId});
            const {presetUpdateUseCase} = catalogContainer();
            const result = await presetUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/presets");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
