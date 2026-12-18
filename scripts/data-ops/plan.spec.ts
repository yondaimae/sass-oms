import {describe, it, expect, vi} from 'vitest';
import {executeRun, isProdConfirmed, planSteps, RunDeps} from './plan';

// docs/feature/ops/data-script-runner.md Rule C/D/E
const deps = (overrides: Partial<RunDeps> = {}): RunDeps => ({
    checkBackup: vi.fn(() => ({ok: true as const})),
    isTTY: true,
    ask: vi.fn(async () => 'prod'),
    runStep: vi.fn(async () => 0),
    log: vi.fn(),
    ...overrides,
});
const labels = (d: RunDeps) => vi.mocked(d.runStep).mock.calls.map(([step]) => step.label);

describe('planSteps()', () => {
    it('Rule C: runs only --dry-run when APPLY is not given', () => {
        expect(planSteps(false)).toEqual([{label: 'dry-run', args: ['--dry-run']}]);
    });

    it('Rule E: an apply is followed by a --dry-run --expect-none verification', () => {
        expect(planSteps(true)).toEqual([{label: 'apply', args: []}, {label: 'verify', args: ['--dry-run', '--expect-none']}]);
    });
});

describe('executeRun()', () => {
    it('Rule E: after an apply, runs the verification and fails the run if work is left', async () => {
        const d = deps({runStep: vi.fn(async (step) => (step.label === 'verify' ? 1 : 0))});
        expect(await executeRun('staging', true, d)).toBe(1);
        expect(labels(d)).toEqual(['apply', 'verify']);
    });

    it('Rule E: does not run the verification dry-run when the apply step failed', async () => {
        const d = deps({runStep: vi.fn(async () => 3)});
        expect(await executeRun('staging', true, d)).toBe(3);
        expect(labels(d)).toEqual(['apply']);
    });

    it('Rule D: checks the backup before asking to type prod', async () => {
        const d = deps({checkBackup: vi.fn(() => ({ok: false as const, reason: 'no backup'}))});
        expect(await executeRun('prod', true, d)).not.toBe(0);
        expect(d.ask).not.toHaveBeenCalled();
        expect(d.runStep).not.toHaveBeenCalled();
    });

    it('Rule D: refuses anything but the exact word or a non-TTY', async () => {
        const wrong = deps({ask: vi.fn(async () => 'yes')});
        expect(await executeRun('prod', true, wrong)).not.toBe(0);
        expect(wrong.runStep).not.toHaveBeenCalled();

        const noTty = deps({isTTY: false});
        expect(await executeRun('prod', true, noTty)).not.toBe(0);
        expect(noTty.ask).not.toHaveBeenCalled();
        expect(noTty.runStep).not.toHaveBeenCalled();

        const ok = deps();
        expect(await executeRun('prod', true, ok)).toBe(0);
        expect(labels(ok)).toEqual(['apply', 'verify']);
    });

    it('Rule D: never asks for confirmation or a backup on dev/staging or on a prod dry-run', async () => {
        for (const [env, apply] of [['dev', true], ['staging', true], ['prod', false]] as const) {
            const d = deps();
            expect(await executeRun(env, apply, d)).toBe(0);
            expect(d.checkBackup).not.toHaveBeenCalled();
            expect(d.ask).not.toHaveBeenCalled();
        }
    });

    it('accepts the confirmation word with surrounding whitespace but no other variation', () => {
        expect(isProdConfirmed(' prod\n')).toBe(true);
        for (const answer of ['Prod', 'PROD', 'production', 'y', '', null]) expect(isProdConfirmed(answer), String(answer)).toBe(false);
    });
});
