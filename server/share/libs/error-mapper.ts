import {ZodError} from "zod";
import {ResponseError} from "../dto/share.dto";
import {DomainError} from "../domain/errors/domain.error";
import {MessageKeyMap} from "@/messages";

// error ที่ไม่คาดคิด: ห้ามส่งข้อความดิบ (Prisma/Supabase/invariant ภายใน) กลับไปที่ client — log ฝั่ง server พร้อม traceId แทน
// (withTrace ไม่ log เอง และ error ที่ throw นอก UseCase ไม่ลง ErrorLog) ดู docs/fix/security/g6-unexpected-error-message.md
const logUnexpected = (error: unknown, traceId?: string) =>
    console.error(`[unexpected-error] traceId=${traceId ?? ''}`, error);

export function mapErrorToResponse(error: unknown, traceId?: string): ResponseError {
    if (error instanceof ZodError) {
        return {
            success: false,
            code: 'VALIDATION_ERROR',
            statusCode: 400,
            message: 'Validation error',
            issues: error.issues,
            traceId: traceId ?? '',
        };
    }

    // Domain error
    if (error instanceof DomainError) {
        return {
            success: false,
            code: error.code,
            statusCode: error.statusCode,
            message: error.message,
            traceId: traceId ?? '',
        };
    }

    // Other JS Error
    if (error instanceof Error) {
        logUnexpected(error, traceId);
        return {
            success: false,
            code: 'SERVER_ERROR',
            statusCode: 500,
            message: MessageKeyMap.error.common,
            traceId: traceId ?? '',
        };
    }

    // Unknown
    logUnexpected(error, traceId);
    return {
        success: false,
        code: 'UNKNOWN_ERROR',
        statusCode: 500,
        message: 'Something went wrong',
        traceId: traceId ?? '',
    };
}
