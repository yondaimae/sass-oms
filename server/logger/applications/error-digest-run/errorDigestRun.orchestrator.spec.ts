import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ErrorDigestRunOrchestrator} from './errorDigestRun.orchestrator';
import {ErrorDigestSummary, IErrorDigestRepository} from '@/server/logger/domain/repositories/errorDigest.repository';
import {ErrorDigestReadyEvent} from '@/server/logger/domain/events/errorDigestReady.event';
import {IEventBus} from '@/server/share/events/domain/eventBus.interface';

// docs/feature/logger/error-digest-email.md
const NOW = new Date('2026-10-07T01:00:00.000Z');
const EMPTY: ErrorDigestSummary = {unexpectedTotal: 0, expectedTotal: 12, groupCount: 0, groups: []};
const WITH_ERRORS: ErrorDigestSummary = {
    unexpectedTotal: 3, expectedTotal: 5, groupCount: 1,
    groups: [{action: 'InvoiceBatchCreate', layer: 'usecase', message: 'boom', count: 3, lastSeenAt: NOW, exampleTraceId: 'abc'}],
};

describe('ErrorDigestRunOrchestrator', () => {
    let repo: IErrorDigestRepository;
    let eventBus: IEventBus;

    beforeEach(() => {
        repo = {summarizeSince: vi.fn().mockResolvedValue(WITH_ERRORS)};
        eventBus = {publish: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn()} as unknown as IEventBus;
    });

    it('Rule D: summarizes the 24 hours before the run, top 20 groups', async () => {
        await new ErrorDigestRunOrchestrator(repo, eventBus).execute(NOW);
        expect(repo.summarizeSince).toHaveBeenCalledWith(new Date('2026-10-06T01:00:00.000Z'), 20);
    });

    it('publishes the digest when there were unexpected errors', async () => {
        const result = await new ErrorDigestRunOrchestrator(repo, eventBus).execute(NOW);
        const event = vi.mocked(eventBus.publish).mock.calls[0][0] as ErrorDigestReadyEvent;
        expect(event).toBeInstanceOf(ErrorDigestReadyEvent);
        expect(event.summary).toEqual(WITH_ERRORS);
        expect(event.until).toEqual(NOW);
        expect(result).toEqual({unexpectedTotal: 3, expectedTotal: 5, sent: true});
    });

    it('Rule C: sends nothing when there were no unexpected errors', async () => {
        vi.mocked(repo.summarizeSince).mockResolvedValueOnce(EMPTY);
        const result = await new ErrorDigestRunOrchestrator(repo, eventBus).execute(NOW);
        expect(eventBus.publish).not.toHaveBeenCalled();
        expect(result).toEqual({unexpectedTotal: 0, expectedTotal: 12, sent: false});
    });
});
