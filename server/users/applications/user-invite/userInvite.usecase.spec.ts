import {describe, it, expect, vi} from 'vitest';
import {UserInviteUseCase} from './userInvite.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const command = {email: 'new@example.com', firstName: 'A', lastName: 'B', roleId: 'OPERATOR', workSpaceId: 'ws-1'} as const;

describe('UserInviteUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'p1'});
        const useCase = new UserInviteUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle(command);
        expect(result).toEqual({id: 'p1'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('limit exceeded'));
        const useCase = new UserInviteUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(command)).rejects.toThrow('limit exceeded');
    });

    // ห้าม PII ใน log (CLAUDE.md) — AuditLog/error log เก็บได้แค่ id/role/workspace ดู docs/feature/users/add-existing-member-to-workspace.md
    it('Rule H: logs no email or name on success or failure', async () => {
        const logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()};
        const useCase = new UserInviteUseCase(mockOrchestrator as any, logger as unknown as WinstonLogger);

        mockOrchestrator.execute.mockResolvedValueOnce({id: 'p1', existing: true});
        await useCase.handle(command);
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('limit exceeded'));
        await expect(useCase.handle(command)).rejects.toThrow();

        const logged = JSON.stringify([...logger.info.mock.calls, ...logger.error.mock.calls, ...logger.warn.mock.calls, ...logger.debug.mock.calls]);
        expect(logged).not.toContain('new@example.com');
        expect(logged).not.toMatch(/"firstName"|"lastName"|"email"/);
        expect(logged).toContain('"existing":true');
    });
});

