export interface IMeterRecordReviseRepository {
    reviseCorrection(command: {
        previousSourceId: string;
        newPrevReading: number;
        newCurrReading: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // unitPrice ไม่ใช่ input ตรงนี้ — ฝั่ง meter domain resolve เองจาก UtilitySetting ที่ตั้งไว้เสมอ
    // (hard error ถ้ายังไม่ได้ตั้งค่า) ดู MeterRecordCreateForInvoiceOrchestrator
    createForInvoice(command: {
        roomId: string;
        type: 'ELECTRIC' | 'WATER';
        prevReading: number;
        currReading: number;
        cycleMonth: number;
        cycleYear: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;
}
