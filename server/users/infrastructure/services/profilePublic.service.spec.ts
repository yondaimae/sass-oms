import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfilePublicService} from './profilePublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockFindNamesByIdsUseCase = {handle: vi.fn()};
const mockAssignOwnerUseCase = {handle: vi.fn()};
const mockFindRecipientUseCase = {handle: vi.fn()};
const mockFindContactsByIdsUseCase = {handle: vi.fn()};
const mockFindByIdUseCase = {handle: vi.fn()};
const mockFindByEmailUseCase = {handle: vi.fn()};
const mockCreateUseCase = {handle: vi.fn()};
const mockSoftDeleteByWorkspaceUseCase = {handle: vi.fn()};
const mockFindOwnerRecipientsUseCase = {handle: vi.fn()};
const mockCountSeatsUseCase = {handle: vi.fn()};

describe('ProfilePublicService', () => {
    let service: ProfilePublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new ProfilePublicService(mockFindNamesByIdsUseCase as any, mockAssignOwnerUseCase as any, mockFindRecipientUseCase as any, mockFindContactsByIdsUseCase as any,
            mockFindByIdUseCase as any, mockFindByEmailUseCase as any, mockCreateUseCase as any,
            mockSoftDeleteByWorkspaceUseCase as any, mockFindOwnerRecipientsUseCase as any, mockCountSeatsUseCase as any);
    });

    it('findNamesByIds reads traceId/audit from ALS and forwards them to its usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockFindNamesByIdsUseCase.handle.mockResolvedValueOnce([{id: 'p1', fullName: 'Somchai Jaidee'}]);

        const result = await service.findNamesByIds(['p1']);

        expect(mockFindNamesByIdsUseCase.handle).toHaveBeenCalledWith(
            {ids: ['p1']},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
        expect(result).toEqual([{id: 'p1', fullName: 'Somchai Jaidee'}]);
    });

    it('assignOwner reads traceId/audit from ALS and forwards them to its own usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '127.0.0.2', userAgent: 'workspaces-service'}});
        mockAssignOwnerUseCase.handle.mockResolvedValueOnce(undefined);

        await service.assignOwner({profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'});

        expect(mockAssignOwnerUseCase.handle).toHaveBeenCalledWith(
            {profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'},
            'trace-2',
            {ip: '127.0.0.2', userAgent: 'workspaces-service'},
        );
        expect(mockFindNamesByIdsUseCase.handle).not.toHaveBeenCalled();
    });

    // B5 — docs/feature/tenant/plan-expiry-reminder-email.md
    it('listOwnerRecipientsByTenantId goes through its own usecase with traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-9', audit: {ip: 'system', userAgent: 'cron'}});
        mockFindOwnerRecipientsUseCase.handle.mockResolvedValueOnce([{name: 'A B', email: 'a@x.com'}]);

        const result = await service.listOwnerRecipientsByTenantId('tenant-1');

        expect(mockFindOwnerRecipientsUseCase.handle).toHaveBeenCalledWith({tenantId: 'tenant-1'}, 'trace-9', {ip: 'system', userAgent: 'cron'});
        expect(result).toEqual([{name: 'A B', email: 'a@x.com'}]);
    });

    // BR-37 — tenant นับที่นั่งทั้ง tenant ก่อนเปลี่ยนแผน
    it('countSeatsByTenantId goes through its own usecase with the ALS audit context', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-8', audit: {ip: '127.0.0.1', userAgent: 'tenant-service'}});
        mockCountSeatsUseCase.handle.mockResolvedValueOnce(4);

        expect(await service.countSeatsByTenantId('tenant-1')).toBe(4);
        expect(mockCountSeatsUseCase.handle).toHaveBeenCalledWith('tenant-1', 'trace-8', {ip: '127.0.0.1', userAgent: 'tenant-service'});
    });

    it('findRecipientByProfileId goes through its own usecase with traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-3', audit: {ip: '127.0.0.3', userAgent: 'notification-service'}});
        mockFindRecipientUseCase.handle.mockResolvedValueOnce({name: 'A B', email: 'a@x.com'});

        const result = await service.findRecipientByProfileId('p1');

        expect(mockFindRecipientUseCase.handle).toHaveBeenCalledWith(
            {profileId: 'p1'},
            'trace-3',
            {ip: '127.0.0.3', userAgent: 'notification-service'},
        );
        expect(result).toEqual({name: 'A B', email: 'a@x.com'});
    });

    it('findContactsByIds goes through its own usecase with traceId/audit read from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-4', audit: {ip: '127.0.0.4', userAgent: 'tenant-service'}});
        mockFindContactsByIdsUseCase.handle.mockResolvedValueOnce([{id: 'p1', name: 'A B', email: 'a@x.com'}]);

        const result = await service.findContactsByIds(['p1']);

        expect(mockFindContactsByIdsUseCase.handle).toHaveBeenCalledWith({ids: ['p1']}, 'trace-4', {ip: '127.0.0.4', userAgent: 'tenant-service'});
        expect(result).toEqual([{id: 'p1', name: 'A B', email: 'a@x.com'}]);
    });

    // C2 — docs/fix/architecture/auth-cross-domain-public-services.md
    it.each([
        ['findById', () => service.findById('p1'), mockFindByIdUseCase, {id: 'p1'}],
        ['findByEmail', () => service.findByEmail('a@x.com'), mockFindByEmailUseCase, {email: 'a@x.com'}],
        ['create', () => service.create({id: 'p1', email: 'a@x.com', firstName: 'A', lastName: 'B'}), mockCreateUseCase,
            {id: 'p1', email: 'a@x.com', firstName: 'A', lastName: 'B'}],
    ])('%s goes through its own usecase with traceId/audit from ALS', async (_name, call, useCase, command) => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-9', audit: {ip: '1.1.1.1', userAgent: 'auth-service'}});
        useCase.handle.mockResolvedValueOnce({id: 'p1'});

        const result = await call();

        expect(useCase.handle).toHaveBeenCalledWith(command, 'trace-9', {ip: '1.1.1.1', userAgent: 'auth-service'});
        expect(result).toEqual({id: 'p1'});
    });

    // phase 2 — cascade ตอนลบ workspace (tenant เรียก) ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('softDeleteMembershipsOfWorkspace goes through its own usecase with traceId/audit from ALS', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-7', audit: {ip: '1.1.1.1', userAgent: 'tenant-service'}});
        mockSoftDeleteByWorkspaceUseCase.handle.mockResolvedValueOnce(undefined);

        await service.softDeleteMembershipsOfWorkspace('ws-2');

        expect(mockSoftDeleteByWorkspaceUseCase.handle).toHaveBeenCalledWith('ws-2', 'trace-7', {ip: '1.1.1.1', userAgent: 'tenant-service'});
    });
});
