import {DeleteIdSchema, DeleteSchema} from "../zod/schema";
import {z} from "zod";

export interface ResponseError {
    success: boolean,
    code: string,
    statusCode: number,
    message: string,
    issues?: any[],
    traceId?: string
}

export interface ResponseCommand<T = object> {
    data: T
}

export interface ResponseListCommand {
    total: number
}

export const DefaultPagination = {
    skip: 0,
    take: 50,
}
export type DeleteCommand = z.infer<typeof DeleteSchema>
export type DeleteIdCommand = z.infer<typeof DeleteIdSchema>
