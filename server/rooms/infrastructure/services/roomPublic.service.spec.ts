import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomPublicService} from './roomPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockFindOccupiedUseCase = {handle: vi.fn()};
const mockFindExistUseCase = {handle: vi.fn()};
const mockExistAnyUseCase = {handle: vi.fn()};
const mockFindLiveIdsUseCase = {handle: vi.fn()};
const mockFindLiveRentsUseCase = {handle: vi.fn()};
const mockFindNamesUseCase = {handle: vi.fn()};
const mockCountByTenantUseCase = {handle: vi.fn()};

describe('RoomPublicService', () => {
    let service: RoomPublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new RoomPublicService(mockFindOccupiedUseCase as any, mockFindExistUseCase as any, mockExistAnyUseCase as any, mockFindLiveIdsUseCase as any, mockFindLiveRentsUseCase as any, mockFindNamesUseCase as any, mockCountByTenantUseCase as any);
    });

    it('findOccupiedByIds reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockFindOccupiedUseCase.handle.mockResolvedValueOnce([]);

        await service.findOccupiedByIds(['room-1'], 'ws-1');

        expect(mockFindOccupiedUseCase.handle).toHaveBeenCalledWith(
            {ids: ['room-1'], workSpaceId: 'ws-1'},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
    });

    it('findExistByIds reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '10.0.0.1', userAgent: 'meter-service'}});
        mockFindExistUseCase.handle.mockResolvedValueOnce(['room-1']);

        await service.findExistByIds(['room-1', 'room-2'], 'ws-1');

        expect(mockFindExistUseCase.handle).toHaveBeenCalledWith(
            {ids: ['room-1', 'room-2'], workSpaceId: 'ws-1'},
            'trace-2',
            {ip: '10.0.0.1', userAgent: 'meter-service'},
        );
    });

    it('still forwards undefined traceId/audit when called outside withTrace', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({});
        mockFindOccupiedUseCase.handle.mockResolvedValueOnce([]);

        await service.findOccupiedByIds([], 'ws-1');

        expect(mockFindOccupiedUseCase.handle).toHaveBeenCalledWith({ids: [], workSpaceId: 'ws-1'}, undefined, undefined);
    });

    it('existsByWorkSpaceId reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockExistAnyUseCase.handle.mockResolvedValueOnce(true);

        const result = await service.existsByWorkSpaceId('ws-1');

        expect(mockExistAnyUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-3', {ip: '127.0.0.1', userAgent: 'billing-service'});
        expect(result).toBe(true);
    });

    it('findLiveIdsByWorkSpaceId reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-4', audit: {ip: '127.0.0.1', userAgent: 'meter-service'}});
        mockFindLiveIdsUseCase.handle.mockResolvedValueOnce(['room-1']);

        const result = await service.findLiveIdsByWorkSpaceId('ws-1');

        expect(mockFindLiveIdsUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-4', {ip: '127.0.0.1', userAgent: 'meter-service'});
        expect(result).toEqual(['room-1']);
    });

    it('findLiveRentsByWorkSpaceId forwards workspace and optional ids with the ALS audit context', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-5', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockFindLiveRentsUseCase.handle.mockResolvedValueOnce([{id: 'room-1', baseRent: 3500}]);

        const result = await service.findLiveRentsByWorkSpaceId('ws-1', ['room-1']);

        expect(mockFindLiveRentsUseCase.handle).toHaveBeenCalledWith({workSpaceId: 'ws-1', ids: ['room-1']}, 'trace-5', {ip: '127.0.0.1', userAgent: 'billing-service'});
        expect(result).toEqual([{id: 'room-1', baseRent: 3500}]);
    });

    it('findNamesByIds forwards ids and workspace with the ALS audit context', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-6', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockFindNamesUseCase.handle.mockResolvedValueOnce([{id: 'room-1', name: 'A101'}]);

        const result = await service.findNamesByIds(['room-1'], 'ws-1');

        expect(mockFindNamesUseCase.handle).toHaveBeenCalledWith({ids: ['room-1'], workSpaceId: 'ws-1'}, 'trace-6', {ip: '127.0.0.1', userAgent: 'billing-service'});
        expect(result).toEqual([{id: 'room-1', name: 'A101'}]);
    });

    // BR-37 — tenant นับห้องทั้ง tenant ก่อนเปลี่ยนแผน
    it('countByTenantId goes through its own usecase with the ALS audit context', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-7', audit: {ip: '127.0.0.1', userAgent: 'tenant-service'}});
        mockCountByTenantUseCase.handle.mockResolvedValueOnce(18);

        expect(await service.countByTenantId('tenant-1')).toBe(18);
        expect(mockCountByTenantUseCase.handle).toHaveBeenCalledWith('tenant-1', 'trace-7', {ip: '127.0.0.1', userAgent: 'tenant-service'});
    });
});
