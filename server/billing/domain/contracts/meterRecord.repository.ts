import {ResponseError} from "@/server/share/dto/share.dto";

export interface IMeterRecordListItem {
    id?: string;
    roomId: string;
    type: "ELECTRIC" | "WATER";
    prevReading: number;
    currReading: number;
    unitPrice: number;
    totalAmount?: number;
    cycleMonth: number;
    cycleYear: number;
    isActive: boolean;
    reason?: string;
    referenceId?: string | null;
    actorId?: string;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}

export interface IMeterRecordListRepository {
    list(command: { skip: number; take: number; workSpaceId: string }): Promise<{
        data: IMeterRecordListItem[];
        total: number;
    } | ResponseError>;
}
