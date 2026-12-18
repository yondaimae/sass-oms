import {createHash, randomBytes} from "crypto";

export class PasswordResetTokenService {
    generate(): { rawToken: string, tokenHash: string } {
        const rawToken = randomBytes(32).toString('hex');
        return {rawToken, tokenHash: this.hash(rawToken)};
    }

    hash(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }
}
