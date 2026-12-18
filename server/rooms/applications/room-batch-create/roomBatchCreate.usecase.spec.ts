import {describe, it, expect, vi} from 'vitest';
import {RoomBatchCreateUseCase} from './roomBatchCreate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {RoomBatchCreateCommand} from '@/server/rooms/applications/dto/room.dto';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const command: RoomBatchCreateCommand = {
    workSpaceId: 'ws-1',
    excludedLocalSeqNumbers: [],
    includeBuildingName: true,
    includeFloorNumber: true,
    buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 1, excludedLocalSeqNumbers: []}]}],
    priceTiers: [{baseRent: 3000, roomNumbers: ['A101']}],
    occupiedRoomNumbers: [],
};

describe('RoomBatchCreateUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({count: 1});
        const useCase = new RoomBatchCreateUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle(command);
        expect(result).toEqual({count: 1});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new RoomBatchCreateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(command)).rejects.toThrow('db error');
    });
});
