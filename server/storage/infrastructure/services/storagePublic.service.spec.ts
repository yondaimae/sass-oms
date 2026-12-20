import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StoragePublicService} from './storagePublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: vi.fn(),
}));

import {getAuditContext} from '@/server/share/libs/traceContext';

const mockCreateSignedUrlUseCase = {handle: vi.fn()};
const mockCreateSignedUrlsUseCase = {handle: vi.fn()};
const mockDeleteUseCase = {handle: vi.fn()};
const mockFindUseCase = {handle: vi.fn()};
const mockClaimUseCase = {handle: vi.fn()};
const mockListUseCase = {handle: vi.fn()};
const mockPurgeUseCase = {handle: vi.fn()};

describe('StoragePublicService', () => {
    let service: StoragePublicService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new StoragePublicService(
            mockCreateSignedUrlUseCase as any,
            mockCreateSignedUrlsUseCase as any,
            mockDeleteUseCase as any,
            mockFindUseCase as any,
            mockClaimUseCase as any,
            mockListUseCase as any,
            mockPurgeUseCase as any,
        );
    });

    it('createSignedUrls reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-4', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        const results = [{path: 'slips/a.png', signedUrl: 'https://signed.example/a'}];
        mockCreateSignedUrlsUseCase.handle.mockResolvedValueOnce(results);

        const result = await service.createSignedUrls(['slips/a.png'], 'platFormSlip', 3600);

        expect(mockCreateSignedUrlsUseCase.handle).toHaveBeenCalledWith(
            {paths: ['slips/a.png'], bucket: 'platFormSlip', expiresIn: 3600},
            'trace-4',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
        expect(result).toBe(results);
    });

    it('createSignedUrl reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockCreateSignedUrlUseCase.handle.mockResolvedValueOnce('https://signed.example/x');

        await service.createSignedUrl('slips/a.png', 'platFormSlip', 3600);

        expect(mockCreateSignedUrlUseCase.handle).toHaveBeenCalledWith(
            {path: 'slips/a.png', bucket: 'platFormSlip', expiresIn: 3600},
            'trace-1',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
    });

    it('delete reads traceId/audit from ALS and forwards them to the usecase', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-2', audit: {ip: '127.0.0.1', userAgent: 'billing-service'}});
        mockDeleteUseCase.handle.mockResolvedValueOnce(undefined);

        await service.delete('slips/a.png', 'platFormSlip');

        expect(mockDeleteUseCase.handle).toHaveBeenCalledWith(
            {path: 'slips/a.png', bucket: 'platFormSlip', workSpaceId: undefined, actorId: undefined},
            'trace-2',
            {ip: '127.0.0.1', userAgent: 'billing-service'},
        );
    });

    it('delete also forwards workSpaceId from ALS so the orchestrator can verify cross-tenant ownership', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({
            traceId: 'trace-3',
            audit: {ip: '127.0.0.1', userAgent: 'billing-service', workSpaceId: 'ws-1'},
        });
        mockDeleteUseCase.handle.mockResolvedValueOnce(undefined);

        await service.delete('workspace/ws-1/logo.png', 'workspace');

        expect(mockDeleteUseCase.handle).toHaveBeenCalledWith(
            {path: 'workspace/ws-1/logo.png', bucket: 'workspace', workSpaceId: 'ws-1', actorId: undefined},
            'trace-3',
            {ip: '127.0.0.1', userAgent: 'billing-service', workSpaceId: 'ws-1'},
        );
    });

    it('forwards actorId and workSpaceId from the audit context to delete', async () => {
        vi.mocked(getAuditContext).mockReturnValueOnce({
            traceId: 'trace-5',
            audit: {ip: '127.0.0.1', userAgent: 'users-service', workSpaceId: 'ws-1', actorId: 'actor-1'},
        });
        mockDeleteUseCase.handle.mockResolvedValueOnce(undefined);

        await service.delete('avatars/actor-1/a.png', 'avatars');

        expect(mockDeleteUseCase.handle).toHaveBeenCalledWith(
            {path: 'avatars/actor-1/a.png', bucket: 'avatars', workSpaceId: 'ws-1', actorId: 'actor-1'},
            'trace-5',
            {ip: '127.0.0.1', userAgent: 'users-service', workSpaceId: 'ws-1', actorId: 'actor-1'},
        );
    });

    // A5/A6 — docs/fix/security/slip-upload-abuse.md
    it('forwards the upload-record methods to their use cases with traceId/audit from ALS', async () => {
        const ctx = {traceId: 'trace-9', audit: {ip: 'system', userAgent: 'cron'}};
        vi.mocked(getAuditContext).mockReturnValue(ctx);
        const now = new Date('2026-10-24T00:00:00Z');

        await service.findUploadedObject('p', 'platFormSlip');
        await service.claimUpload('p', 'platFormSlip', now);
        await service.listUnclaimedUploads('platFormSlip', now, 100);
        await service.purgeUnclaimedUploads('platFormSlip', ['p']);

        expect(mockFindUseCase.handle).toHaveBeenCalledWith({path: 'p', bucket: 'platFormSlip'}, 'trace-9', ctx.audit);
        expect(mockClaimUseCase.handle).toHaveBeenCalledWith({path: 'p', bucket: 'platFormSlip', now}, 'trace-9', ctx.audit);
        expect(mockListUseCase.handle).toHaveBeenCalledWith({bucket: 'platFormSlip', before: now, limit: 100}, 'trace-9', ctx.audit);
        expect(mockPurgeUseCase.handle).toHaveBeenCalledWith({bucket: 'platFormSlip', paths: ['p']}, 'trace-9', ctx.audit);
    });
});
