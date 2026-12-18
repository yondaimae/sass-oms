import {describe, it, expect} from 'vitest';
import {PasswordResetTokenService} from './passwordResetToken.service';

describe('PasswordResetTokenService', () => {
    it('produces the same hash for the same raw token', () => {
        const service = new PasswordResetTokenService();
        const hash1 = service.hash('same-raw-token');
        const hash2 = service.hash('same-raw-token');
        expect(hash1).toBe(hash2);
    });

    it('generates a different raw token on each call', () => {
        const service = new PasswordResetTokenService();
        const first = service.generate();
        const second = service.generate();
        expect(first.rawToken).not.toBe(second.rawToken);
    });

    it('returns a tokenHash matching hash(rawToken)', () => {
        const service = new PasswordResetTokenService();
        const {rawToken, tokenHash} = service.generate();
        expect(tokenHash).toBe(service.hash(rawToken));
    });
});
