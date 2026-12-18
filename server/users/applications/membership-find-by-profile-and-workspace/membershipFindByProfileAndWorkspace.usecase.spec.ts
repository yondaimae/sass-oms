import {describe, it, expect, vi} from 'vitest';
import {MembershipFindByProfileAndWorkspaceUseCase} from './membershipFindByProfileAndWorkspace.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {profileId: 'p1', workspaceId: 'ws-1'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('MembershipFindByProfileAndWorkspaceUseCase', () => {
    it('Rule B: logs success at debug level only so authorization adds no AuditLog row', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'OWNER'});

        const result = await new MembershipFindByProfileAndWorkspaceUseCase(orchestrator as never, logger as never).handle(COMMAND, 'trace-1');

        expect(result).toEqual({workspaceId: 'ws-1', roleId: 'OWNER'});
        expect(logger.debug).toHaveBeenCalledTimes(1);
        expect(logger.info).not.toHaveBeenCalled();
    });

    it('Rule B: logs a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new MembershipFindByProfileAndWorkspaceUseCase(orchestrator as never, logger as never).handle(COMMAND, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
