'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {catalogContainer} from "@/server/catalog/di/catalog.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {revalidatePath} from "next/cache";
import {ClientInput} from "@/server/catalog/applications/dto/product.dto";
import {PackTypeUpdateSchema} from "@/server/catalog/applications/dto/packType.dto";
import {PackTypeProps} from "@/server/catalog/domain/entities/packType.entity";

// B3 — แก้ชื่อ/ขนาด/เปิด-ปิดแพ็ก (สูตรที่ใช้แพ็กนี้คำนวณ "ต้องแก้" ใหม่ตอนเปิดหน้าสูตร) · workSpaceId จาก context เสมอ (ใส่หลัง spread — client ทับไม่ได้)
export const packTypeUpdateAction = async (command: ClientInput<typeof PackTypeUpdateSchema>) => {
    return withTrace(
        async (traceId): Promise<PackTypeProps | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_pack_type');
            const newCommand = await PackTypeUpdateSchema.parseAsync({...command, workSpaceId});
            const {packTypeUpdateUseCase} = catalogContainer();
            const result = await packTypeUpdateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
            revalidatePath("/settings/pack-types");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
