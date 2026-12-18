import {describe, it, expect} from 'vitest';
import {findConflicts, renderUseCaseFiles, UseCaseSpec} from './generateUseCase.template';

// generator ของ Orchestrator + UseCase + spec — กติกา log อยู่ใน template จึงทำผิดไม่ได้
// ดู docs/fix/architecture/phase1-boundary-rules-and-tooling.md (E)
const base: UseCaseSpec = {
    domain: 'users',
    folder: 'profile-find-by-id',
    name: 'ProfileFindById',
    repo: 'IProfileRepository',
    repoImport: '@/server/users/domain/repositories/profile.repository',
    method: 'findById',
    entity: 'Profile',
    kind: 'read',
};

const file = (files: { path: string; content: string }[], suffix: string) =>
    files.find((f) => f.path.endsWith(suffix))!.content;

describe('renderUseCaseFiles', () => {
    it('creates the orchestrator, use case and both specs in the use-case folder', () => {
        expect(renderUseCaseFiles(base).map((f) => f.path)).toEqual([
            'server/users/applications/profile-find-by-id/profileFindById.orchestrator.ts',
            'server/users/applications/profile-find-by-id/profileFindById.orchestrator.spec.ts',
            'server/users/applications/profile-find-by-id/profileFindById.usecase.ts',
            'server/users/applications/profile-find-by-id/profileFindById.usecase.spec.ts',
        ]);
    });

    it('Rule E: a read use case logs success with logReadSuccess, never logAuditSuccess', () => {
        const useCase = file(renderUseCaseFiles(base), '.usecase.ts');
        expect(useCase).toContain('logReadSuccess(this.logger');
        expect(useCase).not.toContain('logAuditSuccess');
        expect(useCase).toContain('logAuditFail(this.logger');
    });

    it('Rule E: a mutation use case logs success with logAuditSuccess', () => {
        const useCase = file(renderUseCaseFiles({...base, kind: 'mutation'}), '.usecase.ts');
        expect(useCase).toContain('logAuditSuccess(this.logger');
        expect(useCase).not.toContain('logReadSuccess');
    });

    it('Rule E: the generated spec checks the log rule of its kind', () => {
        expect(file(renderUseCaseFiles(base), '.usecase.spec.ts')).toContain('logs success at debug level only (no AuditLog row)');
        expect(file(renderUseCaseFiles({...base, kind: 'mutation'}), '.usecase.spec.ts')).toContain('writes an AuditLog entry on success');
    });

    it('wires the right ErrorDomain, entity and repository method', () => {
        const files = renderUseCaseFiles(base);
        expect(file(files, '.usecase.ts')).toContain('domain: ErrorDomain.USER');
        expect(file(files, '.usecase.ts')).toContain("entityType: 'Profile'");
        expect(file(files, '.orchestrator.ts')).toContain('return this.repository.findById(command);');
    });

    it('rejects a domain it does not know', () => {
        expect(() => renderUseCaseFiles({...base, domain: 'unknown'})).toThrow(/domain/);
    });
});

describe('findConflicts', () => {
    it('Rule E: never overwrites existing files', () => {
        const files = renderUseCaseFiles(base);
        expect(findConflicts(files, (path) => path.endsWith('.usecase.ts'))).toEqual([
            'server/users/applications/profile-find-by-id/profileFindById.usecase.ts',
        ]);
    });
});
