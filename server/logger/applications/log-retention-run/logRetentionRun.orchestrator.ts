import {ILogRetentionRepository} from "@/server/logger/domain/repositories/logRetention.repository";
import {
    AUDIT_LOG_RETENTION_DAYS,
    cutoffOf,
    ERROR_LOG_RETENTION_DAYS,
    RETENTION_BATCH_SIZE,
    RETENTION_MAX_BATCHES,
} from "@/server/logger/domain/services/logRetention.policy";

export interface TableRetentionResult {
    deleted: number;
    more: boolean; // ครบจำนวนชุดสูงสุดแล้วยังเหลือ — รอบถัดไปลบต่อ
}

export interface LogRetentionRunResult {
    auditLog: TableRetentionResult;
    errorLog: TableRetentionResult;
}

// job รายวัน (B6): ลบ AuditLog/ErrorLog ที่เกินอายุทีละชุด ดู docs/feature/logger/b6-data-retention.md
export class LogRetentionRunOrchestrator {
    constructor(private readonly repository: ILogRetentionRepository) {
    }

    async execute(now: Date): Promise<LogRetentionRunResult> {
        const auditLog = await this.drain((limit) =>
            this.repository.deleteAuditLogsBatch(cutoffOf(now, AUDIT_LOG_RETENTION_DAYS), limit));
        const errorLog = await this.drain((limit) =>
            this.repository.deleteErrorLogsBatch(cutoffOf(now, ERROR_LOG_RETENTION_DAYS), limit));
        return {auditLog, errorLog};
    }

    private async drain(deleteBatch: (limit: number) => Promise<number>): Promise<TableRetentionResult> {
        let deleted = 0;
        for (let batch = 0; batch < RETENTION_MAX_BATCHES; batch++) {
            const count = await deleteBatch(RETENTION_BATCH_SIZE);
            deleted += count;
            if (count < RETENTION_BATCH_SIZE) return {deleted, more: false};
        }
        return {deleted, more: true};
    }
}
