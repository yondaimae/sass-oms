import {describe, it, expect} from 'vitest';
import {randomBytes} from 'crypto';
import {TrialIdentityService} from './trialIdentity.service';

// C2 — docs/feature/auth/email-confirmation-and-trial-block.md
const service = new TrialIdentityService(randomBytes(32));

describe('TrialIdentityService.keyOf', () => {
    it('Rule F: treats case and surrounding whitespace as the same mailbox', () => {
        expect(service.keyOf('  Owner@Example.COM ')).toBe('owner@example.com');
    });

    it('Rule F: strips +tag from the local part for any domain', () => {
        expect(service.keyOf('owner+trial2@example.com')).toBe('owner@example.com');
        expect(service.keyOf('owner+a+b@outlook.com')).toBe('owner@outlook.com');
    });

    it('Rule F: removes dots from gmail local part and maps googlemail.com to gmail.com', () => {
        expect(service.keyOf('o.w.n.e.r+x@googlemail.com')).toBe('owner@gmail.com');
        expect(service.keyOf('O.Wner@Gmail.com')).toBe('owner@gmail.com');
    });

    it('Rule F: keeps dots significant on other domains', () => {
        expect(service.keyOf('a.b@corp.com')).not.toBe(service.keyOf('ab@corp.com'));
    });

    it('Rule F: does not collide different mailboxes', () => {
        expect(service.keyOf('a@gmail.com')).not.toBe(service.keyOf('b@gmail.com'));
        expect(service.keyOf('a@gmail.com')).not.toBe(service.keyOf('a@outlook.com'));
    });
});

describe('TrialIdentityService.hashOf', () => {
    it('Rule G: gives the same 64-hex hash for every alias of a mailbox and never contains the email', () => {
        const hash = service.hashOf('Owner+x@gmail.com');
        expect(hash).toMatch(/^[0-9a-f]{64}$/);
        expect(hash).toBe(service.hashOf('o.wner@googlemail.com'));
        expect(hash).not.toContain('owner');
    });

    it('Rule G: hashes with a secret key so the same email under another key differs', () => {
        expect(new TrialIdentityService(randomBytes(32)).hashOf('owner@gmail.com')).not.toBe(service.hashOf('owner@gmail.com'));
    });

    it('refuses to start without a 32-byte key (a wrong key would silently let repeat trials through)', () => {
        expect(() => new TrialIdentityService(Buffer.alloc(0))).toThrow();
    });
});
