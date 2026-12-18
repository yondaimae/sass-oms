import {describe, it, expect, vi} from 'vitest';
import {RoomSubscriptionGroupCreateUseCase} from './roomSubscriptionGroupCreate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('RoomSubscriptionGroupCreateUseCase', () => {
    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new RoomSubscriptionGroupCreateUseCase(mockOrchestrator as any, mockLogger);

        await expect(useCase.handle({
            name: 'ค่าอินเทอร์เน็ต', workSpaceId: 'ws-1', amount: 300, isActive: true, roomIds: ['room-1'],
        })).rejects.toThrow('db error');
    });
});
