export interface IMeterReadingRepository {
    findByCycle(workSpaceId: string, roomId: string[], cycleMonth: number, cycleYear: number): Promise<{
        id?: string;
        roomId: string;
        type: "ELECTRIC" | "WATER";
        prevReading: number;
        currReading: number;
        unitPrice: number;
        totalAmount?: number;
        cycleMonth: number;
        cycleYear: number;
        isActive?: boolean;
        reason: string;
        referenceId: string | null;
        createdAt?: Date;
        updatedAt?: Date;
        deletedAt?: Date | null;
    }[]>
}
