import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpacePublicService} from './workSpacePublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockProfileCompleteCheckUseCase = {handle: vi.fn()};
const mockCreateDefaultUseCase = {handle: vi.fn()};
const mockFindTenantIdUseCase = {handle: vi.fn()};
const mockFindNameUseCase = {handle: vi.fn()};

describe('WorkSpacePublicService', () => {
    let service: WorkSpacePublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new WorkSpacePublicService(mockProfileCompleteCheckUseCase as any, mockCreateDefaultUseCase as any, mockFindTenantIdUseCase as any, mockFindNameUseCase as any);
    });

    it('hasCompletedProfile reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockProfileCompleteCheckUseCase.handle.mockResolvedValueOnce(true);

        const result = await service.hasCompletedProfile('ws-1');

        expect(mockProfileCompleteCheckUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-1', {ip: '127.0.0.1', userAgent: 'billing-service'});
        expect(result).toBe(true);
    });

    // C2 — docs/fix/architecture/auth-cross-domain-public-services.md
    it('create goes through its own usecase with traceId/audit from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '1.1.1.1', userAgent: 'auth-service'}});
        mockCreateDefaultUseCase.handle.mockResolvedValueOnce({id: 'ws-1'});
        const props = {name: 'Default', description: 'Default', tenantId: 't1'};

        const result = await service.create(props);

        expect(mockCreateDefaultUseCase.handle).toHaveBeenCalledWith(props, 'trace-2', {ip: '1.1.1.1', userAgent: 'auth-service'});
        expect(mockProfileCompleteCheckUseCase.handle).not.toHaveBeenCalled();
        expect(result).toEqual({id: 'ws-1'});
    });

    // phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('findTenantIdByWorkSpaceId goes through its own usecase with traceId/audit from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '1.1.1.1', userAgent: 'auth-service'}});
        mockFindTenantIdUseCase.handle.mockResolvedValueOnce('tenant-1');

        const result = await service.findTenantIdByWorkSpaceId('ws-1');

        expect(mockFindTenantIdUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-3', {ip: '1.1.1.1', userAgent: 'auth-service'});
        expect(result).toBe('tenant-1');
    });

    // notification — ชื่อหอพักในอีเมลแจ้งคนที่ถูกเพิ่ม docs/fix/users/add-member-from-other-tenant.md
    it('findNameById goes through its own usecase with traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-9', audit: {ip: '1.1.1.1', userAgent: 'ua'}});
        mockFindNameUseCase.handle.mockResolvedValueOnce('หอพักสุขใจ');

        expect(await service.findNameById('ws-1')).toBe('หอพักสุขใจ');
        expect(mockFindNameUseCase.handle).toHaveBeenCalledWith('ws-1', 'trace-9', {ip: '1.1.1.1', userAgent: 'ua'});
    });
});
