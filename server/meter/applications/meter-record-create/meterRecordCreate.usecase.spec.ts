import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterRecordCreateUseCase} from './meterRecordCreate.usecase';
import {MeterRecordCutOffDayError} from '@/server/meter/domain/errors/meter.error';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';

const TX = {tx: true};
const makeUnitOfWorkFactory = (): IUnitOfWorkFactory => ({
    create: vi.fn(() => ({
        runInTransaction: vi.fn((fn: (tx: unknown) => unknown) => fn(TX)),
    })),
} as unknown as IUnitOfWorkFactory);

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
} as unknown as WinstonLogger;

const commands = [
    {
        roomId: 'room-1',
        type: 'WATER' as const,
        prevReading: 50,
        currReading: 80,
        unitPrice: 18,
        cycleMonth: 6,
        cycleYear: 2025,
        isActive: false,
        reason: 'บันทึกประจำเดือน',
        referenceId: 'ref-1',
    },
];

describe('MeterRecordCreateUseCase', () => {
    let useCase: MeterRecordCreateUseCase;
    let orchestratorFactory: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockOrchestrator.execute.mockResolvedValue([]);
        orchestratorFactory = vi.fn().mockReturnValue(mockOrchestrator);
        useCase = new MeterRecordCreateUseCase(makeUnitOfWorkFactory(), orchestratorFactory as any, mockLogger);
    });

    // แถวที่ถูกแทนที่และแถวเดือนถัดไปที่ถูกเลื่อน ต้องเขียนใน transaction เดียว — docs/fix/meter/meter-reading-correction.md
    it('builds the orchestrator with the transaction client', async () => {
        await useCase.handle(commands, 'ws-1', 'actor-1');
        expect(orchestratorFactory).toHaveBeenCalledWith(TX);
    });

    // BR-56 — docs/fix/meter/meter-reading-correction.md Rule E
    it('Rule E: logs before and after readings and amounts for replaced and cascaded readings', async () => {
        const corrections = [
            {
                meterReadingId: 'new-1', replacedId: 'old-1', roomId: 'room-1', type: 'WATER', cycleMonth: 6, cycleYear: 2025, cascade: false,
                before: {prevReading: 10, currReading: 80, totalAmount: 1260}, after: {prevReading: 0, currReading: 80, totalAmount: 1440},
            },
            {
                meterReadingId: 'new-2', replacedId: 'old-2', roomId: 'room-1', type: 'WATER', cycleMonth: 7, cycleYear: 2025, cascade: true,
                before: {prevReading: 80, currReading: 120, totalAmount: 720}, after: {prevReading: 90, currReading: 120, totalAmount: 540},
            },
        ];
        mockOrchestrator.execute.mockResolvedValueOnce(corrections);

        await useCase.handle(commands, 'ws-1', 'actor-1', 'trace-1');

        const [, payload] = vi.mocked(mockLogger.info).mock.calls[0] as [string, Record<string, unknown>];
        expect(JSON.stringify(payload)).toContain('"cascade":true');
        expect(payload).toMatchObject({
            action: 'MeterRecordCreate',
            before: [
                {replacedId: 'old-1', prevReading: 10, currReading: 80, totalAmount: 1260},
                {replacedId: 'old-2', prevReading: 80, currReading: 120, totalAmount: 720},
            ],
            after: [
                {meterReadingId: 'new-1', prevReading: 0, currReading: 80, totalAmount: 1440},
                {meterReadingId: 'new-2', prevReading: 90, currReading: 120, totalAmount: 540},
            ],
            result: {count: 1, corrected: 2},
        });
    });

    it('calls orchestrator.execute with commands, workSpaceId, and actorId', async () => {
        await useCase.handle(commands, 'ws-1', 'actor-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(commands, 'ws-1', 'actor-1');
    });

    it('re-throws generic error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await expect(useCase.handle(commands, 'ws-1', 'actor-1')).rejects.toThrow('db error');
    });

    it('re-throws MeterRecordCutOffDayError from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new MeterRecordCutOffDayError());
        await expect(useCase.handle(commands, 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(MeterRecordCutOffDayError);
    });

    it('does not swallow the error (error propagates)', async () => {
        const originalError = new Error('unexpected');
        mockOrchestrator.execute.mockRejectedValueOnce(originalError);
        const caught = await useCase.handle(commands, 'ws-1', 'actor-1').catch(e => e);
        expect(caught).toBe(originalError);
    });
});
