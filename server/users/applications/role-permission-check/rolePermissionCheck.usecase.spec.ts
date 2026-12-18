import {describe, it, expect, vi} from 'vitest';
import {RolePermissionCheckUseCase} from './rolePermissionCheck.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {roleId: 'OWNER', permissionKey: 'view_room'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('RolePermissionCheckUseCase', () => {
    it('Rule B: logs success at debug level only so authorization adds no AuditLog row', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce(true);

        const result = await new RolePermissionCheckUseCase(orchestrator as never, logger as never).handle(COMMAND, 'trace-1');

        expect(result).toEqual(true);
        expect(logger.debug).toHaveBeenCalledTimes(1);
        expect(logger.info).not.toHaveBeenCalled();
    });

    it('Rule B: logs a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new RolePermissionCheckUseCase(orchestrator as never, logger as never).handle(COMMAND, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
