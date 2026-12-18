import {describe, it, expect, vi} from 'vitest';
import {ProfileFindByEmailUseCase} from './profileFindByEmail.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {email: 'a@x.com'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('ProfileFindByEmailUseCase', () => {
    // signup อ่านอีเมลซ้ำ = read → debug ตามกติกา log ใหม่ (phase 1 แทน Rule D เดิมของ C2)
    it('logs success at debug level only (no AuditLog row)', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({id: 'p1'});

        const result = await new ProfileFindByEmailUseCase(orchestrator as never, logger as never)
            .handle(COMMAND, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual({id: 'p1'});
        expect(logger.debug).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
        expect(logger.info).not.toHaveBeenCalled();
    });

    it('re-throws error from orchestrator', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new ProfileFindByEmailUseCase(orchestrator as never, logger as never).handle(COMMAND))
            .rejects.toThrow('db error');
    });
});
