// ลบ log เก่าทีละชุด — คืนจำนวนที่ลบในชุดนั้น (น้อยกว่า limit = หมดแล้ว) ดู docs/feature/logger/b6-data-retention.md
export interface ILogRetentionRepository {
    deleteAuditLogsBatch(cutoff: Date, limit: number): Promise<number>;

    deleteErrorLogsBatch(cutoff: Date, limit: number): Promise<number>;
}
