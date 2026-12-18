import {describe, it, expect} from 'vitest';
import {
    DocumentHop,
    finalReplica,
    missingReplicasMessage,
    replicasSeen,
    shouldKeepVisiting,
    VisitRecord,
} from './replicaTracking';

// K20 — ReplicaTracker ต้องไม่ผ่าน/ล้มเพราะโชคของ Caddy round_robin ดู docs/fix/e2e/prodlike-replica-tracker-redirects.md
const hop = (url: string, status: number, replica: string): DocumentHop => ({url, status, replica});

// warm-up ของ Rule R2 (trace 2026-12-12): document สุดท้ายตกที่ web-1 ทุกครั้ง แต่ web-2 ตอบ redirect /settings
const redirectVisit = (): VisitRecord => ({
    hops: [hop('/meter-record', 307, 'web-1'), hop('/settings', 307, 'web-2'), hop('/settings/payment-methods', 200, 'web-1')],
});
const plainVisit = (replica: string): VisitRecord => ({hops: [hop('/meter-record', 200, replica)]});

describe('Rule A: a visit cannot pass or fail by round-robin luck', () => {
    it('counts every replica in a redirect chain during warm-up', () => {
        const visits = [redirectVisit(), redirectVisit(), redirectVisit(), redirectVisit()];
        expect(replicasSeen(visits, 'any-document')).toEqual(['web-1', 'web-2']);
    });

    it('reload scope counts only the replica that served the final page', () => {
        const visits = [redirectVisit(), redirectVisit()];
        expect(replicasSeen(visits, 'final-document')).toEqual(['web-1']);
        expect(replicasSeen([plainVisit('web-1'), plainVisit('web-2')], 'final-document')).toEqual(['web-1', 'web-2']);
    });

    it("keeps the visit's replica as the final document's replica", () => {
        expect(finalReplica(redirectVisit())).toBe('web-1');
    });

    it('ignores responses without the replica header', () => {
        expect(replicasSeen([plainVisit('?'), plainVisit('web-2')], 'any-document')).toEqual(['web-2']);
    });
});

describe('Rule B: the check is not weakened, and a failure says what it saw', () => {
    const limits = {min: 4, max: 12, expectHeader: true};

    it('keeps visiting past the minimum until both replicas are seen, up to the cap', () => {
        const fourOnWeb1 = Array.from({length: 4}, () => plainVisit('web-1'));
        expect(shouldKeepVisiting(fourOnWeb1, 'final-document', limits)).toBe(true);
        const twelveOnWeb1 = Array.from({length: 12}, () => plainVisit('web-1'));
        expect(shouldKeepVisiting(twelveOnWeb1, 'final-document', limits)).toBe(false);
    });

    it('never stops before the minimum, even when both replicas are already seen', () => {
        expect(shouldKeepVisiting([plainVisit('web-1'), plainVisit('web-2')], 'final-document', limits)).toBe(true);
    });

    it('stops at the minimum when both replicas are already seen or the header is not expected', () => {
        const mixed = [plainVisit('web-1'), plainVisit('web-2'), plainVisit('web-1'), plainVisit('web-2')];
        expect(shouldKeepVisiting(mixed, 'final-document', limits)).toBe(false);
        const unknown = Array.from({length: 4}, () => plainVisit('?'));
        expect(shouldKeepVisiting(unknown, 'final-document', {...limits, expectHeader: false})).toBe(false);
    });

    it('passes with no message once both replicas are seen', () => {
        expect(missingReplicasMessage('warm-up', [redirectVisit()], 'any-document')).toBeNull();
    });

    it('after the cap with one replica, the failure lists the replica of every request', () => {
        const visits = [redirectVisit(), redirectVisit()];
        const message = missingReplicasMessage('reloads', visits, 'final-document');
        expect(message).toContain('reloads: requests must reach both web-1 and web-2');
        expect(message).toContain('saw web-1');
        expect(message).toContain('#1 /meter-record 307 web-1 → /settings 307 web-2 → /settings/payment-methods 200 web-1');
        expect(message).toContain('#2 ');
    });
});
