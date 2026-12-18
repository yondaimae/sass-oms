import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UtilitySettingFindForCycleUseCase} from './utilitySettingFindForCycle.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {workSpaceId: 'ws-1', type: 'ELECTRIC' as const, cycleMonth: 10, cycleYear: 2026};

describe('UtilitySettingFindForCycleUseCase', () => {
    let useCase: UtilitySettingFindForCycleUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new UtilitySettingFindForCycleUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(null);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('returns the orchestrator result', async () => {
        const entity = UtilitySettingEntity.create({workSpaceId: 'ws-1', type: 'ELECTRIC', unitPrice: 8, isActive: true});
        mockOrchestrator.execute.mockResolvedValueOnce(entity);
        const result = await useCase.handle(command);
        expect(result).toBe(entity);
    });

    // read สำเร็จ → debug ไม่ลง AuditLog (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
    it('logs success at debug level only (no AuditLog row) when the call succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(null);
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.debug).toHaveBeenCalledOnce();
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('db down');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
